/** /api/account — every section of the settings page, now persisted. */
import express, { Router } from 'express';
import QRCode from 'qrcode';
import { all, get, run, transaction, nowIso } from '../db/database.js';
import { decryptText, encryptBytes } from '../lib/crypto.js';
import { badRequest, conflict, notFound, parse, unauthorized, z } from '../lib/http.js';
import { generateSecret, otpauthUrl, verifyTotp } from '../lib/totp.js';
import { clearSessionCookie, requireAuth, setSessionCookie } from '../middleware/auth.js';
import { notify } from '../services/notifications.js';
import { checkPassword, findById, hashPassword, profileView } from '../services/users.js';

const router = Router();
router.use(requireAuth);

const me = req => profileView(findById(req.user.id));

function confirmPassword(req, password) {
  if (!password || !checkPassword(password, req.user.password_hash)) throw unauthorized('Your current password is incorrect.');
}

router.get('/', (req, res) => res.json({ user: me(req) }));

const ProfileSchema = z.object({
  firstName: z.string().trim().min(1, 'First Name is required.').max(40),
  lastName: z.string().trim().min(1, 'Last Name is required.').max(40),
  email: z.email('Please enter a valid email address.'),
  phone: z.string().trim().max(20).optional().or(z.literal('')),
  bio: z.string().trim().max(280).optional().or(z.literal('')),
});
router.patch('/profile', (req, res) => {
  const b = parse(ProfileSchema, req.body);
  const clash = get('SELECT id FROM users WHERE email = ? AND id <> ?', b.email.toLowerCase(), req.user.id);
  if (clash) throw conflict('That email is used by another account.');
  run('UPDATE users SET first_name = ?, last_name = ?, email = ?, phone = ?, bio = ? WHERE id = ?',
    b.firstName, b.lastName, b.email.toLowerCase(), b.phone || null, b.bio || null, req.user.id);
  res.json({ user: me(req) });
});

/* Username: once every 30 days, password required. */
router.post('/username', (req, res) => {
  const b = parse(z.object({
    username: z.preprocess(v => (typeof v === 'string' ? v.trim().replace(/^@/, '') : v),
      z.string().regex(/^[A-Za-z0-9_]{3,20}$/, 'Letters, numbers and underscores only. Min 3 characters.')),
    password: z.string().min(1, 'Confirm Password is required.'),
  }), req.body);
  confirmPassword(req, b.password);
  const last = req.user.username_changed_at;
  if (last && Date.now() - new Date(last).getTime() < 30 * 24 * 3600 * 1000) {
    throw badRequest('You can change your username once every 30 days.');
  }
  if (get('SELECT 1 FROM users WHERE username = ? AND id <> ?', b.username, req.user.id)) throw conflict('That username is taken.');
  run('UPDATE users SET username = ?, username_changed_at = ? WHERE id = ?', b.username, nowIso(), req.user.id);
  res.json({ user: me(req) });
});

router.post('/password', (req, res) => {
  const b = parse(z.object({
    current: z.string().min(1, 'Current Password is required.'),
    next: z.string().min(8, 'New Password must be at least 8 characters.')
      .regex(/[A-Z]/, 'New Password needs an uppercase letter.')
      .regex(/\d/, 'New Password needs a number.')
      .regex(/[^A-Za-z0-9]/, 'New Password needs a special character.'),
    confirm: z.string(),
  }).refine(x => x.next === x.confirm, { message: 'New passwords do not match.', path: ['confirm'] }), req.body);
  confirmPassword(req, b.current);
  // Bumping session_version signs out every other device; this one gets a fresh cookie.
  run('UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?', hashPassword(b.next), req.user.id);
  setSessionCookie(res, findById(req.user.id));
  notify(req.user.id, { type: 'warning', title: 'Password changed', body: 'Other devices were signed out.' });
  res.json({ ok: true });
});

/* Simple preferences (notifications, privacy, appearance, region, linked accounts). 2FA has its own routes below. */
const PREF_COLUMNS = {
  tfaMethod: 'tfa_method', notifyEnabled: 'notify_enabled', privacyPublic: 'privacy_public',
  marketing: 'marketing_opt_in', linkedGoogle: 'linked_google', theme: 'theme', language: 'language',
  currency: 'currency', timezone: 'timezone', dateFormat: 'date_format',
};
const PrefsSchema = z.object({
  tfaMethod: z.enum(['app', 'sms', 'email', 'key']), notifyEnabled: z.boolean(),
  privacyPublic: z.boolean(), marketing: z.boolean(), linkedGoogle: z.boolean(), theme: z.enum(['light', 'dark']),
  language: z.string().max(40), currency: z.string().max(20), timezone: z.string().max(30), dateFormat: z.string().max(12),
}).partial();
router.patch('/preferences', (req, res) => {
  const b = parse(PrefsSchema, req.body);
  const entries = Object.entries(b).filter(([k]) => PREF_COLUMNS[k]);
  if (!entries.length) throw badRequest('Nothing to update.');
  transaction(() => {
    for (const [k, v] of entries) {
      run(`UPDATE users SET ${PREF_COLUMNS[k]} = ? WHERE id = ?`, typeof v === 'boolean' ? (v ? 1 : 0) : v, req.user.id);
    }
  });
  res.json({ user: me(req) });
});

/* ===== Profile photo (stored in the database, max 300 KB) ===== */
const AVATAR_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;
router.post('/avatar', express.json({ limit: '600kb' }), (req, res) => {
  const { image } = parse(z.object({ image: z.string().min(30, 'Choose an image.') }), req.body);
  const m = image.match(AVATAR_RE);
  if (!m) throw badRequest('Profile photos must be PNG, JPG or WebP images.');
  if (Buffer.byteLength(m[2], 'base64') > 300 * 1024) throw badRequest('That image is too large (max 300 KB after resizing).');
  run('UPDATE users SET avatar_mime = ?, avatar_data = ?, avatar_updated_at = ? WHERE id = ?', m[1], m[2], nowIso(), req.user.id);
  res.json({ user: me(req) });
});
router.get('/avatar', (req, res) => {
  const u = get('SELECT avatar_mime, avatar_data FROM users WHERE id = ?', req.user.id);
  if (!u?.avatar_data) throw notFound('No profile photo.');
  res.set('Cache-Control', 'private, max-age=86400').type(u.avatar_mime).send(Buffer.from(u.avatar_data, 'base64'));
});
router.delete('/avatar', (req, res) => {
  run('UPDATE users SET avatar_mime = NULL, avatar_data = NULL, avatar_updated_at = ? WHERE id = ?', nowIso(), req.user.id);
  res.json({ user: me(req) });
});

/* ===== Two-factor authentication (authenticator app, RFC 6238) ===== */
router.post('/2fa/setup', async (req, res) => {
  if (req.user.totp_secret) throw conflict('Two-factor authentication is already on.');
  const secret = generateSecret();
  run('UPDATE users SET totp_pending = ? WHERE id = ?', encryptBytes(secret), req.user.id);
  const url = otpauthUrl(secret, req.user.email);
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: '#111a14', light: '#ffffff' } });
  res.json({ secret: secret.match(/.{1,4}/g).join(' '), otpauthUrl: url, qr });
});
router.post('/2fa/enable', (req, res) => {
  const { code } = parse(z.object({ code: z.string().trim() }), req.body);
  const u = get('SELECT totp_pending FROM users WHERE id = ?', req.user.id);
  if (!u?.totp_pending) throw badRequest('Start the setup first.');
  if (!verifyTotp(decryptText(u.totp_pending), code)) throw badRequest('That code is not correct. Enter the 6-digit code shown in your app.');
  run('UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, tfa_method = ? WHERE id = ?', 'app', req.user.id);
  notify(req.user.id, { type: 'reward', title: 'Two-factor authentication on 🛡️', body: 'You will be asked for a code from your authenticator app when you log in.' });
  res.json({ user: me(req) });
});
router.post('/2fa/disable', (req, res) => {
  const b = parse(z.object({ password: z.string().min(1, 'Enter your password.'), code: z.string().trim() }), req.body);
  confirmPassword(req, b.password);
  if (!req.user.totp_secret) throw badRequest('Two-factor authentication is already off.');
  if (!verifyTotp(decryptText(req.user.totp_secret), b.code)) throw badRequest('That code is not correct.');
  run('UPDATE users SET totp_secret = NULL, totp_pending = NULL WHERE id = ?', req.user.id);
  notify(req.user.id, { type: 'warning', title: 'Two-factor authentication turned off', body: 'Your account is now protected by your password only.' });
  res.json({ user: me(req) });
});

/* Payment methods (stored masked; nothing is ever charged). */
router.get('/payment-methods', (req, res) => {
  res.json({ methods: all('SELECT id, kind, label, detail, is_primary FROM payment_methods WHERE user_id = ? ORDER BY is_primary DESC, id', req.user.id) });
});
router.post('/payment-methods', (req, res) => {
  const b = parse(z.object({
    kind: z.enum(['card', 'upi']),
    value: z.string().trim().min(4, 'Enter a UPI ID or card number.'),
  }), req.body);
  let label; let detail;
  if (b.kind === 'upi') {
    if (!/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(b.value)) throw badRequest('Please enter a valid UPI ID (e.g. yourname@upi).');
    label = b.value; detail = 'UPI';
  } else {
    const digits = b.value.replace(/\D/g, '');
    if (digits.length < 12 || digits.length > 19) throw badRequest('Card numbers have 12–19 digits.');
    label = `•••• •••• •••• ${digits.slice(-4)}`; detail = 'Card · saved for demo';
  }
  const first = !get('SELECT 1 FROM payment_methods WHERE user_id = ?', req.user.id);
  run('INSERT INTO payment_methods (user_id, kind, label, detail, is_primary) VALUES (?, ?, ?, ?, ?)', req.user.id, b.kind, label, detail, first ? 1 : 0);
  res.status(201).json({ methods: all('SELECT id, kind, label, detail, is_primary FROM payment_methods WHERE user_id = ? ORDER BY is_primary DESC, id', req.user.id) });
});
router.delete('/payment-methods/:id', (req, res) => {
  const r = run('DELETE FROM payment_methods WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
  if (!r.changes) throw notFound('Payment method not found.');
  res.json({ ok: true });
});

/* Support & feedback */
router.post('/support', (req, res) => {
  const b = parse(z.object({
    subject: z.string().trim().min(3, 'Subject is required.').max(120),
    message: z.string().trim().min(10, 'Please describe your issue (at least 10 characters).').max(2000),
  }), req.body);
  const { lastInsertRowid } = run('INSERT INTO support_tickets (user_id, subject, message) VALUES (?, ?, ?)', req.user.id, b.subject, b.message);
  res.status(201).json({ ticket: `TKT-${String(lastInsertRowid).padStart(5, '0')}` });
});
router.post('/feedback', (req, res) => {
  const b = parse(z.object({
    type: z.string().trim().min(1).max(40),
    message: z.string().trim().min(5, 'Please write at least 5 characters.').max(2000),
  }), req.body);
  run('INSERT INTO feedback (user_id, type, message) VALUES (?, ?, ?)', req.user.id, b.type, b.message);
  res.status(201).json({ ok: true });
});

/* Danger zone: soft-delete and anonymise (ledger rows stay for audit). */
router.delete('/', (req, res) => {
  const b = parse(z.object({ password: z.string().min(1, 'Enter your password to confirm.') }), req.body);
  confirmPassword(req, b.password);
  if (req.user.role === 'admin') throw badRequest('Admin accounts cannot be deleted here.');
  transaction(() => {
    const anon = `deleted_${req.user.id}`;
    run(`UPDATE users SET deleted_at = ?, email = ?, username = ?, first_name = 'Deleted', last_name = 'User',
           phone = NULL, bio = NULL, password_hash = '!' WHERE id = ?`, nowIso(), `${anon}@deleted.invalid`, anon, req.user.id);
    run('DELETE FROM cart_items WHERE user_id = ?', req.user.id);
    run('DELETE FROM payment_methods WHERE user_id = ?', req.user.id);
    run('DELETE FROM chat_messages WHERE user_id = ?', req.user.id);
  });
  clearSessionCookie(res);
  res.json({ ok: true });
});

export default router;
