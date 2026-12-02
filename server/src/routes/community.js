/** Dashboard, reports, KYC and notifications. */
import { Router } from 'express';
import { all, get, run, transaction } from '../db/database.js';
import { badRequest, conflict, parse, z } from '../lib/http.js';
import { encryptBytes } from '../lib/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import { dashboard } from '../services/dashboard.js';
import { listNotifications, markAllRead, notify } from '../services/notifications.js';
import { REPORT_TYPES, createReport } from '../services/reports.js';

const router = Router();
router.use(requireAuth);

router.get('/dashboard', (req, res) => res.json(dashboard(req.user.id, req.user.first_name)));

/** Live platform numbers for the home and about pages, plus the visitor's own totals. */
router.get('/stats', (req, res) => {
  const s = get(`
    SELECT
      (SELECT COUNT(*) FROM coupons WHERE status IN ('active','expired','removed')) AS couponsUploaded,
      (SELECT COUNT(*) FROM coupons WHERE status = 'active') AS activeCoupons,
      (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL) AS members,
      (SELECT COALESCE(SUM(c.est_saving),0) FROM wallet_items w JOIN coupons c ON c.id = w.coupon_id WHERE w.status = 'used') AS totalSaved,
      (SELECT COUNT(*) FROM swaps) AS swaps,
      (SELECT COUNT(*) FROM votes WHERE worked = 1) AS worked,
      (SELECT COUNT(*) FROM votes) AS votes`);
  const categories = Object.fromEntries(all(
    `SELECT cat, COUNT(*) AS n FROM coupons WHERE status = 'active' AND exp >= date('now') GROUP BY cat`).map(r => [r.cat, r.n]));
  const mine = get(`SELECT COALESCE(SUM(c.est_saving),0) AS saved FROM wallet_items w JOIN coupons c ON c.id = w.coupon_id
                    WHERE w.user_id = ? AND w.status = 'used'`, req.user.id);
  res.json({
    ...s,
    accuracy: s.votes ? Math.round((s.worked / s.votes) * 100) : null,
    categories,
    me: { saved: mine.saved },
  });
});

/* Reports */
const ReportSchema = z.object({
  type: z.enum(REPORT_TYPES, { message: 'Please choose what you are reporting.' }),
  target: z.string().trim().min(2, 'Coupon Code or User ID is required.').max(60),
  brand: z.string().trim().max(60).optional().or(z.literal('')),
  description: z.string().trim().min(5, 'Please describe the issue (at least 5 characters).').max(1000),
  email: z.email('Please enter a valid email address.').optional().or(z.literal('')),
});

router.post('/reports', (req, res) => {
  res.status(201).json(createReport(req.user.id, parse(ReportSchema, req.body)));
});
router.get('/reports', (req, res) => {
  res.json({ reports: all('SELECT ref, type, target, status, created_at FROM reports WHERE reporter_id = ? ORDER BY id DESC', req.user.id) });
});

/* KYC — only masked numbers are stored. */
const KycSchema = z.object({
  firstName: z.string().trim().min(1, 'First Name is required.'),
  lastName: z.string().trim().min(1, 'Last Name is required.'),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of Birth is required.'),
  gender: z.string().trim().min(1, 'Gender is required.'),
  phone: z.string().trim().min(8, 'Mobile Number is required.').max(20),
  email: z.email('Please enter a valid email address.'),
  address: z.string().trim().min(5, 'Residential Address is required.').max(300),
  docType: z.string().trim().min(1, 'Document Type is required.'),
  docNumber: z.string().trim().min(4, 'Document Number is required.').max(30),
  bankHolder: z.string().trim().min(2, 'Account Holder Name is required.'),
  accountNumber: z.string().trim().regex(/^\d{6,18}$/, 'Account Number must be 6–18 digits.'),
  ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC Code looks invalid (e.g. SBIN0001234).'),
  bankName: z.string().trim().min(2, 'Bank Name is required.'),
  documents: z.object({
    front: z.string().min(30, 'Please upload the front side of your ID.'),
    back: z.string().optional().or(z.literal('')),
    selfie: z.string().min(30, 'Please take or upload a selfie holding your ID.'),
  }, { message: 'Please upload your ID document and selfie.' }),
}).refine(b => {
  const age = (Date.now() - new Date(b.dob).getTime()) / (365.25 * 24 * 3600 * 1000);
  return age >= 18;
}, { message: 'You must be at least 18 years old.', path: ['dob'] });

router.get('/kyc', (req, res) => {
  const sub = get('SELECT status, doc_type, doc_last4, bank_name, bank_acc_last4, created_at, reviewed_at FROM kyc_submissions WHERE user_id = ? ORDER BY id DESC LIMIT 1', req.user.id);
  res.json({ status: req.user.kyc_status, submission: sub || null });
});

router.post('/kyc', (req, res) => {
  const b = parse(KycSchema, req.body);
  const docs = Object.entries(b.documents).filter(([, v]) => v).map(([side, dataUrl]) => {
    const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) throw badRequest(`The ${side} file must be a JPG, PNG, WebP or PDF.`);
    const bytes = Buffer.from(m[2], 'base64');
    if (bytes.length > 5 * 1024 * 1024) throw badRequest(`The ${side} file is larger than 5 MB.`);
    return { side, mime: m[1], bytes };
  });
  transaction(() => {
    const u = get('SELECT kyc_status FROM users WHERE id = ?', req.user.id);
    if (u.kyc_status === 'pending') throw conflict('Your KYC is already under review.');
    if (u.kyc_status === 'approved') throw conflict('Your KYC is already approved.');
    run(`INSERT INTO kyc_submissions (user_id, full_name, dob, gender, phone, email, address, doc_type, doc_last4,
           bank_holder, bank_acc_last4, ifsc, bank_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    req.user.id, `${b.firstName} ${b.lastName}`, b.dob, b.gender, b.phone, b.email, b.address, b.docType,
    b.docNumber.slice(-4).toUpperCase(), b.bankHolder, b.accountNumber.slice(-4), b.ifsc, b.bankName);
    const sub = get('SELECT id FROM kyc_submissions WHERE user_id = ? ORDER BY id DESC LIMIT 1', req.user.id);
    for (const d of docs) {
      run('INSERT INTO kyc_documents (submission_id, user_id, side, mime, size_bytes, data_enc) VALUES (?, ?, ?, ?, ?, ?)',
        sub.id, req.user.id, d.side, d.mime, d.bytes.length, encryptBytes(d.bytes));
    }
    run(`UPDATE users SET kyc_status = 'pending' WHERE id = ?`, req.user.id);
  });
  notify(req.user.id, { type: 'info', title: 'KYC submitted', body: "Verification under review. We'll notify you within 24–48 hours." });
  res.status(201).json({ status: 'pending' });
});

/* Notifications */
router.get('/notifications', (req, res) => res.json(listNotifications(req.user.id)));
router.post('/notifications/read', (req, res) => { markAllRead(req.user.id); res.json({ ok: true }); });

export default router;
