/**
 * Trust score (0–100), recomputed from behaviour on every request:
 *   base 50
 *   +4 per completed swap (max +20)
 *   +6 per approved upload (max +24)
 *   +15 when KYC is approved
 *   +1 per "worked" vote on the user's uploads, −3 per "didn't work"
 *   −12 per upheld report against the user's uploads
 */
import { get } from '../db/database.js';

export function trustScore(userId) {
  const r = get(`
    SELECT
      (SELECT COUNT(*) FROM swaps WHERE user_id = $id) AS swaps,
      (SELECT COUNT(*) FROM coupons WHERE uploader_id = $id AND status IN ('active','expired')) AS uploads,
      (SELECT kyc_status FROM users WHERE id = $id) AS kyc,
      (SELECT COUNT(*) FROM votes v JOIN coupons c ON c.id = v.coupon_id WHERE c.uploader_id = $id AND v.worked = 1) AS good,
      (SELECT COUNT(*) FROM votes v JOIN coupons c ON c.id = v.coupon_id WHERE c.uploader_id = $id AND v.worked = 0) AS bad,
      (SELECT COUNT(*) FROM reports r JOIN coupons c ON c.id = r.coupon_id WHERE c.uploader_id = $id AND r.status = 'upheld') AS upheld
  `, { $id: userId });
  const score = 50
    + Math.min(20, r.swaps * 4)
    + Math.min(24, r.uploads * 6)
    + (r.kyc === 'approved' ? 15 : 0)
    + r.good - r.bad * 3
    - r.upheld * 12;
  return Math.max(0, Math.min(100, score));
}

/** Fraud signal used by the admin console: uploaders with many failures. */
export function riskFlags(userId) {
  const r = get(`
    SELECT
      (SELECT COUNT(*) FROM votes v JOIN coupons c ON c.id = v.coupon_id WHERE c.uploader_id = $id AND v.worked = 0) AS bad,
      (SELECT COUNT(*) FROM reports r JOIN coupons c ON c.id = r.coupon_id WHERE c.uploader_id = $id) AS reports
  `, { $id: userId });
  const flags = [];
  if (r.bad >= 3) flags.push(`${r.bad} "didn't work" votes on uploads`);
  if (r.reports >= 2) flags.push(`${r.reports} reports against uploads`);
  return flags;
}
