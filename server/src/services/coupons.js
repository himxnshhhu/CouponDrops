/**
 * Coupon catalogue queries. Public views NEVER include the code — codes are
 * only decrypted in the wallet service, for the owner.
 */
import { all, get } from '../db/database.js';
import { displayDate, todayIso } from '../lib/format.js';

const STATS_SQL = `
  SELECT c.*,
         u.username AS uploader_username,
         (SELECT COUNT(*) FROM votes v WHERE v.coupon_id = c.id AND v.worked = 1) AS worked,
         (SELECT COUNT(*) FROM votes v WHERE v.coupon_id = c.id AND v.worked = 0) AS failed,
         (SELECT COUNT(*) FROM wallet_items w WHERE w.coupon_id = c.id AND w.source <> 'swap') AS purchases,
         (SELECT COUNT(*) FROM wallet_items w WHERE w.coupon_id = c.id
            AND w.acquired_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days')) AS recent
  FROM coupons c LEFT JOIN users u ON u.id = c.uploader_id`;

export function publicView(c) {
  const votes = c.worked + c.failed;
  return {
    id: c.id,
    brand: c.brand,
    cat: c.cat,
    icon: c.icon,
    disc: c.disc,
    exp: displayDate(c.exp),
    expIso: c.exp,
    pts: c.pts,
    cost: c.cost,
    desc: c.descr,
    minOrder: c.min_order,
    status: c.status,
    uploader: c.uploader_username ? '@' + c.uploader_username : null,
    successRate: votes ? Math.round((c.worked / votes) * 100) : null,
    votes,
    purchases: c.purchases,
    redeemed7d: c.recent,
  };
}

export function listActive({ q = '', cat = 'All' } = {}) {
  const query = `%${q.trim().toLowerCase()}%`;
  return all(
    `${STATS_SQL}
     WHERE c.status = 'active' AND c.exp >= ?
       AND (? = 'All' OR c.cat = ?)
       AND (? = '%%' OR lower(c.brand) LIKE ? OR lower(c.cat) LIKE ? OR lower(c.disc) LIKE ? OR lower(c.descr) LIKE ?)
     ORDER BY c.id`,
    todayIso(), cat, cat, query, query, query, query, query,
  ).map(publicView);
}

export function findById(id) {
  return get(`${STATS_SQL} WHERE c.id = ?`, Number(id));
}

export function getActive(id) {
  const c = findById(id);
  if (!c || c.status !== 'active' || c.exp < todayIso()) return null;
  return c;
}

/** Most redeemed in the last 7 days (ties broken by all-time purchases). */
export function trending(limit = 10) {
  return all(`${STATS_SQL} WHERE c.status = 'active' AND c.exp >= ? ORDER BY recent DESC, purchases DESC, c.id LIMIT ?`,
    todayIso(), limit).map(publicView);
}

export function expiringSoon(limit = 4) {
  return all(`${STATS_SQL} WHERE c.status = 'active' AND c.exp >= ? ORDER BY c.exp ASC LIMIT ?`,
    todayIso(), limit).map(publicView);
}

/**
 * "Recommended for you": rank active coupons the user doesn't own by how much
 * they buy in that category, then by popularity.
 */
export function recommendations(userId, limit = 6) {
  const prefs = Object.fromEntries(all(
    `SELECT c.cat, COUNT(*) AS n FROM wallet_items w JOIN coupons c ON c.id = w.coupon_id
     WHERE w.user_id = ? GROUP BY c.cat`, userId).map(r => [r.cat, r.n]));
  const owned = new Set(all(`SELECT coupon_id FROM wallet_items WHERE user_id = ? AND status = 'active'`, userId)
    .map(r => r.coupon_id));
  return listActive()
    .filter(c => !owned.has(c.id))
    .map(c => ({ c, score: (prefs[c.cat] || 0) * 10 + c.redeemed7d * 2 + c.purchases + (c.successRate ?? 50) / 25 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ c }) => ({ ...c, reason: prefs[c.cat] ? `Because you like ${c.cat}` : 'Popular this week' }));
}
