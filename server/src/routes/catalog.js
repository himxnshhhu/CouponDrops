/** /api/coupons — browse, search, trending, recommendations, upload, votes. */
import { Router } from 'express';
import { get, run } from '../db/database.js';
import { encryptCode, hashCode } from '../lib/crypto.js';
import { CATEGORIES, categoryFromLabel, estimateValue, todayIso } from '../lib/format.js';
import { conflict, notFound, parse, z } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import { findById, listActive, publicView, recommendations, trending } from '../services/coupons.js';
import { ownsActive, vote } from '../services/market.js';
import { notify } from '../services/notifications.js';

const router = Router();
// The whole site requires an account, including browsing.
router.use(requireAuth);

router.get('/', (req, res) => {
  const q = String(req.query.q || '').slice(0, 80);
  const cat = String(req.query.cat || 'All');
  res.json({ coupons: listActive({ q, cat }) });
});

router.get('/trending', (_req, res) => res.json({ coupons: trending(10) }));

/** Live points estimate for the upload form. */
router.get('/estimate', (req, res) => {
  const disc = String(req.query.disc || '').slice(0, 40);
  res.json(disc.trim() ? estimateValue(disc) : { pts: null, cost: null, estSaving: null });
});

router.get('/recommendations', requireAuth, (req, res) => {
  res.json({ coupons: recommendations(req.user.id) });
});

router.get('/:id', (req, res) => {
  const c = findById(req.params.id);
  if (!c || c.status !== 'active') throw notFound('Coupon not found.');
  res.json({ coupon: publicView(c), owned: req.user ? ownsActive(req.user.id, c.id) : false });
});

const UploadSchema = z.object({
  brand: z.string().trim().min(2, 'Brand / Store is required.').max(40),
  category: z.string().trim().min(1, 'Category is required.'),
  code: z.string().trim().min(3, 'Coupon Code is required.').max(32)
    .regex(/^[A-Za-z0-9-_]+$/, 'Coupon codes can only contain letters, numbers, - and _.'),
  disc: z.string().trim().min(2, 'Discount Value is required.').max(40),
  expiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expiry Date is required.'),
  minOrder: z.string().trim().max(60).optional().or(z.literal('')),
  terms: z.string().trim().max(600).optional().or(z.literal('')),
});

/** New uploads wait in the admin moderation queue (status 'pending'). */
router.post('/', requireAuth, (req, res) => {
  const body = parse(UploadSchema, req.body);
  if (body.expiry <= todayIso()) throw conflict('That coupon has already expired.');
  if (get(`SELECT 1 FROM coupons WHERE code_hash = ? AND status IN ('pending','active')`, hashCode(body.code))) {
    throw conflict('This code is already listed on Coupon Drops.');
  }
  const cat = categoryFromLabel(body.category);
  const value = estimateValue(body.disc);
  const { lastInsertRowid } = run(
    `INSERT INTO coupons (brand, cat, icon, code_enc, code_hash, disc, exp, pts, cost, est_saving, descr, min_order, terms, status, uploader_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    body.brand, cat, CATEGORIES[cat].icon, encryptCode(body.code), hashCode(body.code), body.disc, body.expiry,
    value.pts, value.cost, value.estSaving,
    [body.disc, body.minOrder].filter(Boolean).join(' · ') + '.', body.minOrder || null, body.terms || null, req.user.id,
  );
  notify(req.user.id, {
    type: 'info', title: 'Upload received',
    body: `${body.brand} ${body.disc} is being reviewed. You'll earn ~${value.pts} pts each time it's redeemed.`,
  });
  res.status(201).json({ id: Number(lastInsertRowid), status: 'pending', estimatedPoints: value.pts });
});

router.post('/:id/vote', requireAuth, (req, res) => {
  const { worked } = parse(z.object({ worked: z.boolean() }), req.body);
  res.json({ coupon: vote(req.user.id, req.params.id, worked) });
});

export default router;
