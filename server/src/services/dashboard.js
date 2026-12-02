/**
 * Dashboard data, computed from the user's real ledger and wallet history.
 */
import { all, get } from '../db/database.js';
import { displayDate, monthLabel, shortDate } from '../lib/format.js';
import { expiringSoon, trending } from './coupons.js';
import * as ledger from './ledger.js';
import { walletSummary } from './market.js';

const ICONS = {
  signup_bonus: '🎁', referral: '🤝', purchase: '🛒', cashback: '💸', upload_reward: '📤',
  swap: '🔄', withdrawal: '🏦', refund: '↩️',
};

/** Last `n` calendar months as {key:'2026-12', label:'Dec'}. */
function lastMonths(n) {
  const out = [];
  const d = new Date();
  d.setUTCDate(1);
  for (let i = n - 1; i >= 0; i--) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    out.push({ key: m.toISOString().slice(0, 7), label: monthLabel(m) });
  }
  return out;
}

function pctChange(now, before) {
  if (!before) return now ? 100 : 0;
  return Math.round(((now - before) / before) * 100);
}

export function dashboard(userId, firstName) {
  const months = lastMonths(6);
  const savingsRows = Object.fromEntries(all(`
    SELECT substr(w.used_at, 1, 7) AS m, SUM(c.est_saving) AS v
    FROM wallet_items w JOIN coupons c ON c.id = w.coupon_id
    WHERE w.user_id = ? AND w.status = 'used' GROUP BY m`, userId).map(r => [r.m, r.v]));
  const pointsRows = Object.fromEntries(all(`
    SELECT substr(created_at, 1, 7) AS m, SUM(amount) AS v FROM ledger
    WHERE user_id = ? AND amount > 0 GROUP BY m`, userId).map(r => [r.m, r.v]));

  const monthlySavings = months.map(m => ({ m: m.label, v: savingsRows[m.key] || 0 }));
  const pointsByMonth = months.map(m => ({ m: m.label, v: pointsRows[m.key] || 0 }));

  // Weekly activity: coupons acquired or used per weekday over the last 7 days.
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const weekCounts = Object.fromEntries(all(`
    SELECT strftime('%w', ts) AS d, COUNT(*) AS n FROM (
      SELECT acquired_at AS ts FROM wallet_items WHERE user_id = $id
      UNION ALL SELECT used_at FROM wallet_items WHERE user_id = $id AND used_at IS NOT NULL
    ) WHERE ts >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days') GROUP BY d`, { $id: userId })
    .map(r => [Number(r.d), r.n]));
  const weekly = [1, 2, 3, 4, 5, 6, 0].map(d => ({ m: days[d], v: weekCounts[d] || 0 }));

  const catRows = all(`
    SELECT c.cat, COUNT(*) AS n FROM wallet_items w JOIN coupons c ON c.id = w.coupon_id
    WHERE w.user_id = ? GROUP BY c.cat ORDER BY n DESC`, userId);
  const catTotal = catRows.reduce((s, r) => s + r.n, 0);
  const categoryBreakdown = catRows.map(r => ({ name: r.cat, n: r.n, pct: catTotal ? Math.round((r.n / catTotal) * 100) : 0 }));

  const counts = get(`
    SELECT
      (SELECT COUNT(*) FROM wallet_items WHERE user_id = $id AND status = 'used') AS used,
      (SELECT COUNT(*) FROM wallet_items WHERE user_id = $id AND status = 'used'
         AND used_at >= strftime('%Y-%m-01T00:00:00.000Z','now')) AS used_month,
      (SELECT COUNT(*) FROM swaps WHERE user_id = $id) AS swaps,
      (SELECT COUNT(*) FROM swaps WHERE user_id = $id AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days')) AS swaps_recent,
      (SELECT COALESCE(SUM(amount),0) FROM ledger WHERE user_id = $id AND amount > 0
         AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days')) AS earned_recent
  `, { $id: userId });

  const summary = walletSummary(userId);
  const thisMonth = monthlySavings.at(-1).v;
  const lastMonth = monthlySavings.at(-2).v;

  const recentTx = ledger.recent(userId, 5).map(t => ({
    icon: ICONS[t.type] || '⭐',
    name: t.description,
    date: shortDate(t.created_at),
    amount: `${t.amount > 0 ? '+' : ''}${t.amount} pts`,
    type: t.amount >= 0 ? 'earn' : 'spend',
  }));

  const history = all(`
    SELECT w.status, w.source, w.price_pts, w.payment_method, w.acquired_at, c.brand, c.disc, c.icon
    FROM wallet_items w JOIN coupons c ON c.id = w.coupon_id
    WHERE w.user_id = ? ORDER BY w.acquired_at DESC LIMIT 50`, userId).map(r => ({
    icon: r.icon,
    name: `${r.brand} · ${r.disc}`,
    source: r.source,
    date: displayDate(r.acquired_at),
    acquiredAt: r.acquired_at,
    pts: r.payment_method === 'upi' ? 'UPI' : r.source === 'swap' ? 'Swap' : `-${r.price_pts} pts`,
    status: { active: 'Active', used: 'Used', swapped: 'Swapped', expired: 'Expired' }[r.status],
  }));

  const news = all('SELECT * FROM news ORDER BY created_at DESC');
  const hour = new Date().getHours();

  return {
    greeting: `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}, ${firstName} 👋`,
    period: new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
    stats: {
      totalSaved: summary.savedTotal,
      savedChange: pctChange(thisMonth, lastMonth),
      couponsUsed: counts.used,
      usedThisMonth: counts.used_month,
      points: summary.points,
      earnedRecent: counts.earned_recent,
      swaps: counts.swaps,
      swapsRecent: counts.swaps_recent,
    },
    monthlySavings, pointsByMonth, weekly, categoryBreakdown, recentTx, history,
    trending: trending(10),
    expiring: expiringSoon(4),
    news: {
      deals: news.filter(n => n.kind === 'deal').map(n => ({ tag: n.tag, tagColor: n.tag_color, title: n.title, meta: n.meta })),
      updates: news.filter(n => n.kind === 'update').map(n => ({ tag: n.tag, tagColor: n.tag_color, title: n.title, meta: n.meta })),
    },
  };
}
