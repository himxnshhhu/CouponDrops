/**
 * Coupon code protection.
 * Codes are stored encrypted (AES-256-GCM) and only decrypted for the owner.
 * An HMAC of the normalised code lets us detect duplicate uploads and match
 * reports to coupons without storing the plaintext.
 */
import crypto from 'node:crypto';
import { config } from '../config.js';

export const normaliseCode = code => String(code).trim().toUpperCase().replace(/\s+/g, '');

export function encryptCode(code) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', config.codeKey, iv);
  const enc = Buffer.concat([cipher.update(normaliseCode(code), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, enc].map(b => b.toString('base64')).join('.');
}

export function decryptCode(payload) {
  const [iv, tag, enc] = payload.split('.').map(s => Buffer.from(s, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', config.codeKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}

/** Encrypt arbitrary text or bytes (AES-256-GCM) → "iv.tag.ciphertext" (base64 parts). */
export function encryptBytes(data) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', config.codeKey, iv);
  const enc = Buffer.concat([cipher.update(Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8')), cipher.final()]);
  return [iv, cipher.getAuthTag(), enc].map(b => b.toString('base64')).join('.');
}

export function decryptBytes(payload) {
  const [iv, tag, enc] = payload.split('.').map(s => Buffer.from(s, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', config.codeKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]);
}

export const decryptText = payload => decryptBytes(payload).toString('utf8');

/** SHA-256 hex digest (for storing password-reset tokens). */
export const sha256 = value => crypto.createHash('sha256').update(String(value)).digest('hex');

export function hashCode(code) {
  return crypto.createHmac('sha256', config.codeKey).update(normaliseCode(code)).digest('hex');
}
