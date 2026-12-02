/** Cart, purchases, wallet, withdrawals and swaps. All routes require a session. */
import { Router } from 'express';
import { all } from '../db/database.js';
import { badRequest, notFound, parse, z } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import { findById, getActive } from '../services/coupons.js';
import * as market from '../services/market.js';

const router = Router();
router.use(requireAuth);

const id = z.coerce.number().int().positive();

/* Cart */
router.get('/cart', (req, res) => res.json(market.cartView(req.user.id)));
router.post('/cart', (req, res) => {
  const { couponId } = parse(z.object({ couponId: id }), req.body);
  res.status(201).json(market.addToCart(req.user.id, couponId));
});
router.delete('/cart/:couponId', (req, res) => res.json(market.removeFromCart(req.user.id, req.params.couponId)));
router.post('/cart/checkout', (req, res) => res.json(market.checkout(req.user.id)));

/* Single purchase. UPI is simulated: the ID is format-checked, nothing is charged. */
const PurchaseSchema = z.object({
  couponId: id,
  method: z.enum(['points', 'upi']),
  upiId: z.string().trim().optional(),
}).refine(b => b.method !== 'upi' || /^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(b.upiId || ''), {
  message: 'Please enter a valid UPI ID (e.g. yourname@upi).', path: ['upiId'],
});
router.post('/purchases', (req, res) => {
  const body = parse(PurchaseSchema, req.body);
  res.status(201).json(market.purchase(req.user.id, body.couponId, body.method));
});

/* Wallet */
router.get('/wallet', (req, res) => {
  res.json({ summary: market.walletSummary(req.user.id), items: market.walletItems(req.user.id) });
});
router.post('/wallet/items/:itemId/use', (req, res) => res.json({ summary: market.markUsed(req.user.id, req.params.itemId) }));
router.post('/wallet/withdraw', (req, res) => {
  const { points } = parse(z.object({ points: z.coerce.number().int().positive('Enter how many points to withdraw.') }), req.body);
  res.status(201).json(market.requestWithdrawal(req.user.id, points));
});
router.get('/wallet/withdrawals', (req, res) => {
  res.json({ withdrawals: all('SELECT id, points, amount_inr, status, created_at FROM withdrawals WHERE user_id = ? ORDER BY id DESC', req.user.id) });
});

/* Swaps */
router.get('/swaps/feed', (_req, res) => res.json({ feed: market.feed(8) }));
router.get('/swaps/quote', (req, res) => {
  const offerItemId = Number(req.query.offerItemId);
  const wantCouponId = Number(req.query.wantCouponId);
  const item = market.walletItems(req.user.id, { includeCodes: false }).find(i => i.itemId === offerItemId && i.status === 'active');
  if (!item) throw notFound('That coupon is not in your wallet.');
  const want = getActive(wantCouponId);
  if (!want) throw notFound('The coupon you want is no longer available.');
  if (want.id === item.couponId) throw badRequest('Pick a different coupon to receive than the one you offer.');
  res.json({ delta: market.swapQuote(item.pts, want.pts), offered: item.pts, wanted: want.pts });
});
router.post('/swaps', (req, res) => {
  const body = parse(z.object({ offerItemId: id, wantCouponId: id }), req.body);
  const r = market.executeSwap(req.user.id, body.offerItemId, body.wantCouponId);
  res.status(201).json({
    swapId: r.swapId, delta: r.delta, balance: r.balance,
    offered: { brand: r.offered.brand, disc: r.offered.disc }, received: { brand: r.want.brand, disc: r.want.disc },
  });
});

/* Swap candidates for a wallet item ("what can I swap X for?") */
router.get('/swaps/suggestions/:itemId', (req, res) => {
  const item = market.walletItems(req.user.id, { includeCodes: false })
    .find(i => i.itemId === Number(req.params.itemId) && i.status === 'active');
  if (!item) throw notFound('That coupon is not in your wallet.');
  const offered = findById(item.couponId);
  const owned = new Set(market.walletItems(req.user.id, { includeCodes: false }).filter(i => i.status === 'active').map(i => i.couponId));
  const options = all(`SELECT id FROM coupons WHERE status = 'active' AND id <> ?`, offered.id)
    .map(r => getActive(r.id)).filter(c => c && !owned.has(c.id))
    .map(c => ({ id: c.id, brand: c.brand, disc: c.disc, cat: c.cat, pts: c.pts, delta: market.swapQuote(offered.pts, c.pts) }))
    .sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta));
  res.json({ offered: { brand: offered.brand, pts: offered.pts }, options: options.slice(0, 8) });
});

export default router;
