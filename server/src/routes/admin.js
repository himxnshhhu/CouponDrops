/** /api/admin — moderation and platform overview. Admin role required. */
import { Router } from 'express';
import { all, get, run, transaction, nowIso } from '../db/database.js';
import { decryptBytes } from '../lib/crypto.js';
import { badRequest, notFound, parse, z } from '../lib/http.js';
import { recentMail } from '../services/mailer.js';
import { displayDate } from '../lib/format.js';
import { requireAdmin } from '../middleware/auth.js';
import * as ledger from '../services/ledger.js';
import { notify } from '../services/notifications.js';
import { riskFlags, trustScore } from '../services/trust.js';

const router = Router();
router.use(requireAdmin);

router.get('/overview', (_req, res) => {
  const s = get(`
    SELECT
      (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL) AS users,
      (SELECT COUNT(*) FROM coupons WHERE status = 'active') AS activeCoupons,
      (SELECT COUNT(*) FROM coupons WHERE status = 'pending') AS pendingUploads,
      (SELECT COUNT(*) FROM wallet_items WHERE source <> 'swap') AS purchases,
      (SELECT COUNT(*) FROM swaps) AS swaps,
      (SELECT COUNT(*) FROM reports WHERE status = 'open') AS openReports,
      (SELECT COUNT(*) FROM kyc_submissions WHERE status = 'pending') AS pendingKyc,
      (SELECT COUNT(*) FROM withdrawals WHERE status = 'requested') AS pendingWithdrawals,
      (SELECT COALESCE(SUM(amount),0) FROM ledger) AS pointsInCirculation,
      (SELECT COUNT(*) FROM chat_messages WHERE role = 'user') AS chatMessages,
      (SELECT COUNT(*) FROM support_tickets WHERE status = 'open') AS openTickets
  `);
  res.json({ stats: s });
});

/* Upload moderation */
router.get('/uploads', (_req, res) => {
  const rows = all(`SELECT c.id, c.brand, c.cat, c.icon, c.disc, c.exp, c.pts, c.cost, c.descr, c.created_at, u.username, u.id AS uid
                    FROM coupons c JOIN users u ON u.id = c.uploader_id WHERE c.status = 'pending' ORDER BY c.id`);
  res.json({ uploads: rows.map(r => ({ ...r, exp: displayDate(r.exp), trust: trustScore(r.uid), flags: riskFlags(r.uid) })) });
});

router.post('/uploads/:id/:decision', (req, res) => {
  const decision = req.params.decision;
  if (!['approve', 'reject'].includes(decision)) throw badRequest('Decision must be approve or reject.');
  const c = get(`SELECT * FROM coupons WHERE id = ? AND status = 'pending'`, Number(req.params.id));
  if (!c) throw notFound('Upload not found or already reviewed.');
  run('UPDATE coupons SET status = ? WHERE id = ?', decision === 'approve' ? 'active' : 'rejected', c.id);
  notify(c.uploader_id, decision === 'approve'
    ? { type: 'reward', title: 'Your coupon is live 🎉', body: `${c.brand} ${c.disc} is now in the shop. You earn ${c.pts} pts each time it's redeemed.`, page: 'shop' }
    : { type: 'warning', title: 'Upload not approved', body: `${c.brand} ${c.disc} did not pass review.` });
  res.json({ ok: true });
});

/* Reports: uphold removes the coupon (and hurts the uploader's trust score). */
router.get('/reports', (_req, res) => {
  res.json({ reports: all(`SELECT r.*, u.username AS reporter, c.brand AS coupon_brand, c.status AS coupon_status
                           FROM reports r JOIN users u ON u.id = r.reporter_id LEFT JOIN coupons c ON c.id = r.coupon_id
                           ORDER BY (r.status = 'open') DESC, r.id DESC LIMIT 50`) });
});

router.post('/reports/:id/resolve', (req, res) => {
  const { action } = parse(z.object({ action: z.enum(['uphold', 'dismiss']) }), req.body);
  const r = get(`SELECT * FROM reports WHERE id = ? AND status = 'open'`, Number(req.params.id));
  if (!r) throw notFound('Report not found or already resolved.');
  transaction(() => {
    run('UPDATE reports SET status = ?, resolved_at = ? WHERE id = ?', action === 'uphold' ? 'upheld' : 'dismissed', nowIso(), r.id);
    if (action === 'uphold' && r.coupon_id) {
      run(`UPDATE coupons SET status = 'removed' WHERE id = ?`, r.coupon_id);
      const c = get('SELECT uploader_id, brand FROM coupons WHERE id = ?', r.coupon_id);
      if (c.uploader_id) notify(c.uploader_id, { type: 'warning', title: 'A coupon of yours was removed', body: `${c.brand} was removed after a report was upheld.` });
    }
  });
  notify(r.reporter_id, {
    type: 'info', title: `Report ${r.ref} ${action === 'uphold' ? 'upheld' : 'reviewed'}`,
    body: action === 'uphold' ? 'Thanks, we removed the coupon.' : 'We reviewed your report and found no problem.',
  });
  res.json({ ok: true });
});

/* KYC review */
router.get('/kyc', (_req, res) => {
  const subs = all(`SELECT k.*, u.username FROM kyc_submissions k JOIN users u ON u.id = k.user_id
                    ORDER BY (k.status = 'pending') DESC, k.id DESC LIMIT 50`);
  const docs = all('SELECT id, submission_id, side, mime, size_bytes FROM kyc_documents');
  res.json({ submissions: subs.map(s => ({ ...s, documents: docs.filter(d => d.submission_id === s.id) })) });
});

/** Decrypt and stream one KYC file (admins only; never cached). */
router.get('/kyc/documents/:docId', (req, res) => {
  const d = get('SELECT * FROM kyc_documents WHERE id = ?', Number(req.params.docId));
  if (!d) throw notFound('Document not found.');
  res.set('Cache-Control', 'no-store').type(d.mime).send(decryptBytes(d.data_enc));
});

router.post('/kyc/:id/:decision', (req, res) => {
  const decision = req.params.decision;
  if (!['approve', 'reject'].includes(decision)) throw badRequest('Decision must be approve or reject.');
  const k = get(`SELECT * FROM kyc_submissions WHERE id = ? AND status = 'pending'`, Number(req.params.id));
  if (!k) throw notFound('Submission not found or already reviewed.');
  const status = decision === 'approve' ? 'approved' : 'rejected';
  transaction(() => {
    run('UPDATE kyc_submissions SET status = ?, reviewed_at = ? WHERE id = ?', status, nowIso(), k.id);
    run('UPDATE users SET kyc_status = ? WHERE id = ?', status, k.user_id);
  });
  notify(k.user_id, decision === 'approve'
    ? { type: 'reward', title: 'KYC approved ✅', body: 'You can now withdraw cashback to your bank account.', page: 'wallet' }
    : { type: 'warning', title: 'KYC not approved', body: 'Please resubmit with clearer documents.', page: 'kyc' });
  res.json({ ok: true });
});

/* Withdrawals (SIMULATED payouts) */
router.get('/withdrawals', (_req, res) => {
  res.json({ withdrawals: all(`SELECT w.*, u.username FROM withdrawals w JOIN users u ON u.id = w.user_id
                               ORDER BY (w.status = 'requested') DESC, w.id DESC LIMIT 50`) });
});

router.post('/withdrawals/:id/:decision', (req, res) => {
  const decision = req.params.decision;
  if (!['pay', 'reject'].includes(decision)) throw badRequest('Decision must be pay or reject.');
  const w = get(`SELECT * FROM withdrawals WHERE id = ? AND status = 'requested'`, Number(req.params.id));
  if (!w) throw notFound('Withdrawal not found or already processed.');
  transaction(() => {
    run('UPDATE withdrawals SET status = ?, updated_at = ? WHERE id = ?', decision === 'pay' ? 'paid' : 'rejected', nowIso(), w.id);
    if (decision === 'reject') ledger.post(w.user_id, w.points, 'refund', `Withdrawal #${w.id} rejected, points returned`, w.id);
  });
  notify(w.user_id, decision === 'pay'
    ? { type: 'reward', title: `₹${w.amount_inr} withdrawal marked paid`, body: 'Demo payout. No real money was transferred.' }
    : { type: 'warning', title: 'Withdrawal rejected', body: `${w.points} pts were returned to your balance.` });
  res.json({ ok: true });
});

/* Support tickets & feedback */
router.get('/support', (_req, res) => {
  res.json({ tickets: all(`SELECT t.*, u.username, u.email FROM support_tickets t JOIN users u ON u.id = t.user_id
                           ORDER BY (t.status = 'open') DESC, t.id DESC LIMIT 100`) });
});
router.post('/support/:id/close', (req, res) => {
  const t = get(`SELECT * FROM support_tickets WHERE id = ? AND status = 'open'`, Number(req.params.id));
  if (!t) throw notFound('Ticket not found or already closed.');
  const reply = parse(z.object({ reply: z.string().trim().max(1000).optional() }), req.body).reply;
  run(`UPDATE support_tickets SET status = 'closed', closed_at = ? WHERE id = ?`, nowIso(), t.id);
  notify(t.user_id, { type: 'info', title: `Support ticket TKT-${String(t.id).padStart(5, '0')} resolved`, body: reply || 'Our team has resolved your ticket.' });
  res.json({ ok: true });
});
router.get('/feedback', (_req, res) => {
  res.json({ feedback: all(`SELECT f.*, u.username FROM feedback f JOIN users u ON u.id = f.user_id ORDER BY f.id DESC LIMIT 100`) });
});

/* News & alerts shown on the dashboard */
router.get('/news', (_req, res) => res.json({ news: all('SELECT * FROM news ORDER BY created_at DESC') }));
router.post('/news', (req, res) => {
  const b = parse(z.object({
    kind: z.enum(['deal', 'update']),
    tag: z.string().trim().min(2, 'Tag is required.').max(20),
    tagColor: z.enum(['badge-green', 'badge-gold', 'badge-blue', 'badge-purple', 'badge-danger']),
    title: z.string().trim().min(5, 'Title is required.').max(140),
  }), req.body);
  const meta = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  run('INSERT INTO news (kind, tag, tag_color, title, meta) VALUES (?, ?, ?, ?, ?)', b.kind, b.tag, b.tagColor, b.title, meta);
  res.status(201).json({ ok: true });
});
router.delete('/news/:id', (req, res) => {
  if (!run('DELETE FROM news WHERE id = ?', Number(req.params.id)).changes) throw notFound('News item not found.');
  res.json({ ok: true });
});

/* Development mailer outbox (password resets, welcome emails) */
router.get('/emails', (_req, res) => res.json({ emails: recentMail(50) }));

/* Users */
router.get('/users', (_req, res) => {
  const users = all(`SELECT id, username, email, role, kyc_status, created_at FROM users WHERE deleted_at IS NULL ORDER BY id`);
  res.json({ users: users.map(u => ({ ...u, points: ledger.balance(u.id), trust: trustScore(u.id), flags: riskFlags(u.id) })) });
});

export default router;
