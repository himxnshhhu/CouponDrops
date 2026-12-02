/**
 * Points ledger. Every earn/spend is an immutable row; the balance is the sum.
 * Callers that debit must run inside a transaction so the balance check and the
 * debit cannot interleave with another request.
 */
import { all, get, run } from '../db/database.js';
import { HttpError } from '../lib/http.js';
import { emitToUser } from './realtime.js';

export function balance(userId) {
  return get('SELECT COALESCE(SUM(amount), 0) AS b FROM ledger WHERE user_id = ?', userId).b;
}

export function post(userId, amount, type, description, refId = null, createdAt = null) {
  if (!Number.isInteger(amount) || amount === 0) return;
  if (createdAt) {
    run('INSERT INTO ledger (user_id, amount, type, description, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      userId, amount, type, description, refId, createdAt);
  } else {
    run('INSERT INTO ledger (user_id, amount, type, description, ref_id) VALUES (?, ?, ?, ?, ?)',
      userId, amount, type, description, refId);
  }
  emitToUser(userId, 'balance', { points: balance(userId) });
}

/** Debit points, failing with 402 when the balance is too low. */
export function debit(userId, amount, type, description, refId = null) {
  const current = balance(userId);
  if (current < amount) {
    throw new HttpError(402, `Not enough points: this needs ${amount} pts and you have ${current} pts.`);
  }
  post(userId, -amount, type, description, refId);
}

export function recent(userId, limit = 5) {
  return all('SELECT * FROM ledger WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?', userId, limit);
}
