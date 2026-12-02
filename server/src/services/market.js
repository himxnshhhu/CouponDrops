/**
 * Marketplace operations: purchase, cart checkout, swaps, wallet, withdrawals.
 * Each operation runs in a single transaction so points and ownership always
 * change together (no half-finished purchases).
 */
import { all, get, run, transaction, nowIso } from '../db/database.js';
import { config } from '../config.js';
import { decryptCode } from '../lib/crypto.js';
import { displayDate, todayIso } from '../lib/format.js';
import { HttpError, badRequest, conflict, notFound } from '../lib/http.js';
import { getActive, publicView, findById } from './coupons.js';
import * as ledger from './ledger.js';
import { notify } from './notifications.js';
import { broadcast, emitToUser } from './realtime.js';

/* ------------------------------------------------------------------ */
/* Wallet                                                              */
/* ------------------------------------------------------------------ */

export function ownsActive(userId, couponId) {
  return !!get(`SELECT 1 FROM wallet_items WHERE user_id = ? AND coupon_id = ? AND status = 'active'`, userId, couponId);
}

export function walletItems(userId, { includeCodes = true } = {}) {
  return all(`
    SELECT w.id AS item_id, w.status AS item_status, w.source, w.price_pts, w.payment_method,
           w.acquired_at, w.used_at, c.*,
           (SELECT worked FROM votes v WHERE v.user_id = w.user_id AND v.coupon_id = c.id) AS my_vote
    FROM wallet_items w JOIN coupons c ON c.id = w.coupon_id
    WHERE w.user_id = ? AND w.status IN ('active','used','expired')
    ORDER BY (w.status = 'active') DESC, w.acquired_at DESC`, userId)
    .map(r => ({
      itemId: r.item_id,
      couponId: r.id,
      brand: r.brand, cat: r.cat, icon: r.icon, disc: r.disc,
      exp: displayDate(r.exp), expIso: r.exp, pts: r.pts,
      status: r.item_status, source: r.source,
      pricePts: r.price_pts, paymentMethod: r.payment_method,
      acquiredAt: r.acquired_at, usedAt: r.used_at,
      myVote: r.my_vote === null ? null : !!r.my_vote,
      code: includeCodes ? decryptCode(r.code_enc) : undefined,
    }));
}

export function walletSummary(userId) {
  const s = get(`
    SELECT
      (SELECT COUNT(*) FROM wallet_items WHERE user_id = $id AND status = 'active') AS active,
      (SELECT COALESCE(SUM(c.est_saving),0) FROM wallet_items w JOIN coupons c ON c.id = w.coupon_id
         WHERE w.user_id = $id AND w.status = 'used'
           AND w.used_at >= strftime('%Y-%m-01T00:00:00.000Z','now')) AS saved_month,
      (SELECT COALESCE(SUM(c.est_saving),0) FROM wallet_items w JOIN coupons c ON c.id = w.coupon_id
         WHERE w.user_id = $id AND w.status = 'used') AS saved_total,
      (SELECT COUNT(*) FROM coupons WHERE uploader_id = $id) AS uploads
  `, { $id: userId });
  const points = ledger.balance(userId);
  return {
    points,
    redeemableInr: Math.floor(points / config.pointsPerRupee),
    couponCount: s.active,
    savedThisMonth: s.saved_month,
    savedTotal: s.saved_total,
    uploads: s.uploads,
  };
}

function addWalletItem(userId, couponId, source, pricePts, method) {
  const { lastInsertRowid } = run(
    `INSERT INTO wallet_items (user_id, coupon_id, source, price_pts, payment_method) VALUES (?, ?, ?, ?, ?)`,
    userId, couponId, source, pricePts, method,
  );
  return Number(lastInsertRowid);
}

/** Uploader earns the coupon's points value each time someone buys it. */
function rewardUploader(coupon, buyerId) {
  if (!coupon.uploader_id || coupon.uploader_id === buyerId) return;
  ledger.post(coupon.uploader_id, coupon.pts, 'upload_reward', `Your ${coupon.brand} coupon was redeemed`, coupon.id);
  notify(coupon.uploader_id, {
    type: 'reward', title: `+${coupon.pts} pts earned`,
    body: `Someone redeemed your ${coupon.brand} ${coupon.disc} coupon.`, page: 'wallet',
  });
}

function assertPurchasable(userId, couponId) {
  const c = getActive(couponId);
  if (!c) throw notFound('This coupon is no longer available.');
  if (c.uploader_id === userId) throw badRequest('You cannot buy a coupon you uploaded.');
  if (ownsActive(userId, c.id)) throw conflict(`${c.brand} ${c.disc} is already in your wallet.`);
  return c;
}

/* ------------------------------------------------------------------ */
/* Purchase & checkout                                                 */
/* ------------------------------------------------------------------ */

/**
 * Buy one coupon. method 'points' debits the ledger; 'upi' is a SIMULATED
 * payment (no money moves) recorded at ₹ = cost / pointsPerRupee.
 */
export function purchase(userId, couponId, method) {
  return transaction(() => {
    const c = assertPurchasable(userId, couponId);
    if (method === 'points') {
      ledger.debit(userId, c.cost, 'purchase', `Bought ${c.brand} ${c.disc}`, c.id);
    }
    const itemId = addWalletItem(userId, c.id, 'purchase', method === 'points' ? c.cost : 0, method);
    const cashback = Math.floor(c.pts * 0.1);
    ledger.post(userId, cashback, 'cashback', `Cashback on ${c.brand}`, c.id);
    run('DELETE FROM cart_items WHERE user_id = ? AND coupon_id = ?', userId, c.id);
    rewardUploader(c, userId);
    return { itemId, code: decryptCode(c.code_enc), cashback, balance: ledger.balance(userId) };
  });
}

export function cartView(userId) {
  const items = all(`
    SELECT c.id FROM cart_items ci JOIN coupons c ON c.id = ci.coupon_id
    WHERE ci.user_id = ? ORDER BY ci.added_at`, userId)
    .map(r => findById(r.id)).filter(Boolean).map(publicView)
    .map(c => ({ ...c, available: c.status === 'active' && c.expIso >= todayIso() }));
  return { items, total: items.filter(i => i.available).reduce((s, c) => s + c.cost, 0) };
}

export function addToCart(userId, couponId) {
  const c = getActive(couponId);
  if (!c) throw notFound('This coupon is no longer available.');
  if (ownsActive(userId, c.id)) throw conflict(`${c.brand} is already in your wallet.`);
  if (get('SELECT 1 FROM cart_items WHERE user_id = ? AND coupon_id = ?', userId, c.id)) {
    throw conflict('Already in your cart!');
  }
  run('INSERT INTO cart_items (user_id, coupon_id) VALUES (?, ?)', userId, c.id);
  return cartView(userId);
}

export function removeFromCart(userId, couponId) {
  run('DELETE FROM cart_items WHERE user_id = ? AND coupon_id = ?', userId, Number(couponId));
  return cartView(userId);
}

/** All-or-nothing checkout: either every coupon is bought or none is. */
export function checkout(userId) {
  return transaction(() => {
    const ids = all('SELECT coupon_id FROM cart_items WHERE user_id = ? ORDER BY added_at', userId).map(r => r.coupon_id);
    if (!ids.length) throw badRequest('Your cart is empty.');
    const coupons = ids.map(id => assertPurchasable(userId, id));
    const total = coupons.reduce((s, c) => s + c.cost, 0);
    ledger.debit(userId, total, 'purchase', `Checkout: ${coupons.map(c => c.brand).join(', ')}`);
    for (const c of coupons) {
      addWalletItem(userId, c.id, 'checkout', c.cost, 'points');
      ledger.post(userId, Math.floor(c.pts * 0.1), 'cashback', `Cashback on ${c.brand}`, c.id);
      rewardUploader(c, userId);
    }
    run('DELETE FROM cart_items WHERE user_id = ?', userId);
    return { count: coupons.length, total, balance: ledger.balance(userId) };
  });
}

/* ------------------------------------------------------------------ */
/* Wallet actions                                                      */
/* ------------------------------------------------------------------ */

function ownedItem(userId, itemId) {
  const item = get('SELECT * FROM wallet_items WHERE id = ? AND user_id = ?', Number(itemId), userId);
  if (!item) throw notFound('That coupon is not in your wallet.');
  return item;
}

export function markUsed(userId, itemId) {
  const item = ownedItem(userId, itemId);
  if (item.status !== 'active') throw badRequest('Only active coupons can be marked as used.');
  run(`UPDATE wallet_items SET status = 'used', used_at = ? WHERE id = ?`, nowIso(), item.id);
  return walletSummary(userId);
}

export function vote(userId, couponId, worked) {
  const owns = get('SELECT 1 FROM wallet_items WHERE user_id = ? AND coupon_id = ?', userId, Number(couponId));
  if (!owns) throw badRequest('You can only rate coupons you own.');
  run(`INSERT INTO votes (user_id, coupon_id, worked) VALUES (?, ?, ?)
       ON CONFLICT(user_id, coupon_id) DO UPDATE SET worked = excluded.worked, created_at = excluded.created_at`,
  userId, Number(couponId), worked ? 1 : 0);
  const c = findById(couponId);
  if (!worked && c?.uploader_id) {
    notify(c.uploader_id, {
      type: 'warning', title: 'A coupon of yours was rated "didn\'t work"',
      body: `${c.brand} ${c.disc}: please check the code is still valid.`,
    });
  }
  return publicView(c);
}

/* ------------------------------------------------------------------ */
/* Swaps                                                               */
/* ------------------------------------------------------------------ */

/**
 * Swap quote: wanting a coupon worth more points costs the difference;
 * swapping down refunds half the difference.
 */
export function swapQuote(offerPts, wantPts) {
  const diff = wantPts - offerPts;
  return diff > 0 ? diff : -Math.floor(-diff / 2);
}

export function executeSwap(userId, offerItemId, wantCouponId) {
  const result = transaction(() => {
    const item = ownedItem(userId, offerItemId);
    if (item.status !== 'active') throw badRequest('That coupon has already been used or swapped.');
    const offered = findById(item.coupon_id);
    const want = getActive(wantCouponId);
    if (!want) throw notFound('The coupon you want is no longer available.');
    if (want.id === offered.id) throw badRequest('Pick a different coupon to receive than the one you offer.');
    if (ownsActive(userId, want.id)) throw conflict(`You already own ${want.brand} ${want.disc}.`);

    const delta = swapQuote(offered.pts, want.pts);
    if (delta > 0) ledger.debit(userId, delta, 'swap', `Swap top-up: ${offered.brand} → ${want.brand}`, want.id);
    if (delta < 0) ledger.post(userId, -delta, 'swap', `Swap refund: ${offered.brand} → ${want.brand}`, want.id);

    run(`UPDATE wallet_items SET status = 'swapped' WHERE id = ?`, item.id);
    const newItem = addWalletItem(userId, want.id, 'swap', 0, 'swap');
    const { lastInsertRowid } = run(
      `INSERT INTO swaps (user_id, offered_item_id, offered_coupon_id, wanted_coupon_id, received_item_id, pts_delta)
       VALUES (?, ?, ?, ?, ?, ?)`, userId, item.id, offered.id, want.id, newItem, delta);
    return { swapId: Number(lastInsertRowid), offered, want, delta, balance: ledger.balance(userId) };
  });
  const event = feed(1)[0];
  if (event) broadcast('swap', event);
  return result;
}

/** Public swap feed. Users with privacy turned off appear as "@someone". */
export function feed(limit = 8) {
  return all(`
    SELECT s.id, s.created_at, u.username, u.privacy_public, o.brand AS offered, w.brand AS wanted
    FROM swaps s JOIN users u ON u.id = s.user_id
    JOIN coupons o ON o.id = s.offered_coupon_id JOIN coupons w ON w.id = s.wanted_coupon_id
    ORDER BY s.created_at DESC, s.id DESC LIMIT ?`, limit)
    .map(r => ({
      id: r.id,
      msg: `@${r.privacy_public ? r.username : 'someone'} swapped ${r.offered} for ${r.wanted}`,
      createdAt: r.created_at,
    }));
}

/* ------------------------------------------------------------------ */
/* Withdrawals                                                         */
/* ------------------------------------------------------------------ */

/** SIMULATED payout request: points are held until an admin marks it paid or rejected. */
export function requestWithdrawal(userId, points) {
  return transaction(() => {
    const user = get('SELECT kyc_status FROM users WHERE id = ?', userId);
    if (user.kyc_status !== 'approved') {
      throw new HttpError(403, 'Complete KYC verification before withdrawing (Menu → KYC Verification).');
    }
    if (points < config.minWithdrawalPoints) throw badRequest(`The minimum withdrawal is ${config.minWithdrawalPoints} pts.`);
    const amount = Math.floor(points / config.pointsPerRupee);
    const { lastInsertRowid } = run('INSERT INTO withdrawals (user_id, points, amount_inr) VALUES (?, ?, ?)',
      userId, points, amount);
    ledger.debit(userId, points, 'withdrawal', `Withdrawal request #${lastInsertRowid} (₹${amount})`, Number(lastInsertRowid));
    emitToUser(userId, 'wallet', {});
    return { id: Number(lastInsertRowid), points, amountInr: amount, balance: ledger.balance(userId) };
  });
}
