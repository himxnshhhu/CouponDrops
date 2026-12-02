/**
 * Background job (runs at start-up and every hour):
 *   - marks coupons past their expiry date as expired (catalogue and wallets)
 *   - warns owners 3 days before an active wallet coupon expires (once)
 */
import { all, get, run, transaction } from '../db/database.js';
import { addDays, displayDate, todayIso } from '../lib/format.js';
import { notify } from '../services/notifications.js';

export function runExpiryJob() {
  const today = todayIso();
  const soon = addDays(new Date(), 3).toISOString().slice(0, 10);
  let expired = 0;
  let warned = 0;

  transaction(() => {
    expired = run(`UPDATE coupons SET status = 'expired' WHERE status = 'active' AND exp < ?`, today).changes;
    const lapsed = all(`SELECT w.id, w.user_id, c.brand, c.disc FROM wallet_items w JOIN coupons c ON c.id = w.coupon_id
                        WHERE w.status = 'active' AND c.exp < ?`, today);
    for (const w of lapsed) {
      run(`UPDATE wallet_items SET status = 'expired' WHERE id = ?`, w.id);
      notify(w.user_id, { type: 'warning', title: 'A coupon expired', body: `${w.brand} ${w.disc} has expired.`, page: 'wallet' });
    }
    const expiring = all(`SELECT w.id, w.user_id, c.brand, c.disc, c.exp FROM wallet_items w JOIN coupons c ON c.id = w.coupon_id
                          WHERE w.status = 'active' AND c.exp BETWEEN ? AND ?`, today, soon);
    for (const w of expiring) {
      const tag = `expiring:${w.id}`;
      if (get(`SELECT 1 FROM notifications WHERE user_id = ? AND type = ?`, w.user_id, tag)) continue;
      notify(w.user_id, {
        type: tag, title: 'Coupon expiring soon ⏰',
        body: `Your ${w.brand} ${w.disc} expires on ${displayDate(w.exp)}. Use it or swap it!`, page: 'wallet',
      });
      warned++;
    }
  });
  return { expired, warned };
}

export function scheduleExpiryJob() {
  const tick = () => {
    try {
      const r = runExpiryJob();
      if (r.expired || r.warned) console.log(`[jobs] expiry: ${r.expired} expired, ${r.warned} reminders sent`);
    } catch (err) {
      console.error('[jobs] expiry job failed:', err);
    }
  };
  tick();
  return setInterval(tick, 60 * 60 * 1000).unref();
}
