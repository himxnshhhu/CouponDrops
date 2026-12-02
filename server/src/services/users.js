/** User accounts: creation, lookup and the profile view sent to the browser. */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { get, run, transaction } from '../db/database.js';
import { config } from '../config.js';
import { conflict } from '../lib/http.js';
import * as ledger from './ledger.js';
import { notify } from './notifications.js';
import { trustScore } from './trust.js';

export const hashPassword = pw => bcrypt.hashSync(pw, 10);
export const checkPassword = (pw, hash) => bcrypt.compareSync(pw, hash);

function uniqueUsername(base) {
  const clean = base.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16) || 'saver';
  let name = `${clean}_drops`;
  for (let i = 2; get('SELECT 1 FROM users WHERE username = ?', name); i++) name = `${clean}_drops${i}`;
  return name;
}

function referralCode() {
  let code;
  do code = 'CD' + crypto.randomBytes(3).toString('hex').toUpperCase();
  while (get('SELECT 1 FROM users WHERE referral_code = ?', code));
  return code;
}

export function createUser({ email, password, firstName, lastName, referral, marketing = false, role = 'user', username }) {
  return transaction(() => {
    if (get('SELECT 1 FROM users WHERE email = ?', email)) throw conflict('An account with this email already exists.');
    const referrer = referral ? get('SELECT id FROM users WHERE referral_code = ? AND deleted_at IS NULL', referral.trim().toUpperCase()) : null;
    const { lastInsertRowid } = run(
      `INSERT INTO users (email, password_hash, first_name, last_name, username, role, referral_code, referred_by, marketing_opt_in)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      email, hashPassword(password), firstName, lastName,
      username || uniqueUsername(firstName), role, referralCode(), referrer?.id ?? null, marketing ? 1 : 0,
    );
    const id = Number(lastInsertRowid);
    ledger.post(id, config.signupBonus, 'signup_bonus', 'Welcome bonus');
    if (referrer) {
      ledger.post(id, config.referralBonus, 'referral', 'Referral bonus');
      ledger.post(referrer.id, config.referralBonus, 'referral', `Referral bonus: ${firstName} joined`);
      notify(referrer.id, { type: 'reward', title: `+${config.referralBonus} pts referral bonus`, body: `${firstName} joined with your code.` });
    }
    notify(id, {
      type: 'info', title: 'Welcome to Coupon Drops 🎉',
      body: `You have ${config.signupBonus} welcome points. Browse the shop or ask DropBot for ideas.`, page: 'shop',
    });
    return id;
  });
}

export const findByEmail = email => get('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL', email);
export const findById = id => get('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', id);

/** Safe profile view (no password hash). */
export function profileView(u) {
  return {
    id: u.id,
    email: u.email,
    firstName: u.first_name,
    lastName: u.last_name,
    username: u.username,
    phone: u.phone,
    bio: u.bio,
    role: u.role,
    referralCode: u.referral_code,
    kycStatus: u.kyc_status,
    usernameChangedAt: u.username_changed_at,
    trustScore: trustScore(u.id),
    avatarUrl: u.avatar_data ? `/api/account/avatar?v=${encodeURIComponent(u.avatar_updated_at || '')}` : null,
    points: ledger.balance(u.id),
    prefs: {
      tfaEnabled: !!u.totp_secret,
      tfaMethod: u.tfa_method,
      notifyEnabled: !!u.notify_enabled,
      privacyPublic: !!u.privacy_public,
      marketing: !!u.marketing_opt_in,
      linkedGoogle: !!u.linked_google,
      theme: u.theme,
      language: u.language,
      currency: u.currency,
      timezone: u.timezone,
      dateFormat: u.date_format,
    },
    createdAt: u.created_at,
  };
}
