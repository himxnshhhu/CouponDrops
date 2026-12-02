/** Issue reports. Reported codes are matched to coupons by HMAC, never by plaintext. */
import crypto from 'node:crypto';
import { get, run } from '../db/database.js';
import { hashCode } from '../lib/crypto.js';
import { notify } from './notifications.js';

export const REPORT_TYPES = ['Invalid Coupon', 'Expired Code', 'Fake / Fraudulent', 'Duplicate', 'User Misconduct', 'Other Issue'];

function newReportRef() {
  let ref;
  do ref = 'RPT-' + crypto.randomInt(1000, 10000);
  while (get('SELECT 1 FROM reports WHERE ref = ?', ref));
  return ref;
}

export function createReport(userId, { type, target, brand = '', description, email = '' }) {
  const coupon = get('SELECT id FROM coupons WHERE code_hash = ?', hashCode(target));
  const ref = newReportRef();
  run(`INSERT INTO reports (ref, reporter_id, type, target, brand, description, email, coupon_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ref, userId, type, target, brand || null, description, email || null, coupon?.id ?? null);
  notify(userId, { type: 'info', title: `Report ${ref} received`, body: 'Our team will review it within 24 hours.' });
  return { ref, linkedCoupon: !!coupon };
}
