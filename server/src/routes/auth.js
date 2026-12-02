/**
 * /api/auth — sign up, log in (with optional 2FA), log out, current session,
 * forgot / reset password.
 */
import crypto from 'node:crypto';
import { Router } from 'express';
import { get, run, transaction, nowIso } from '../db/database.js';
import { decryptText, sha256 } from '../lib/crypto.js';
import { badRequest, parse, unauthorized, z } from '../lib/http.js';
import { verifyTotp } from '../lib/totp.js';
import {
  clearSessionCookie, setSessionCookie, signTwoFactorToken, verifyTwoFactorToken,
} from '../middleware/auth.js';
import { sendMail } from '../services/mailer.js';
import { notify } from '../services/notifications.js';
import { checkPassword, createUser, findByEmail, findById, hashPassword, profileView } from '../services/users.js';

const router = Router();

export const passwordRule = z.string()
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password is too long.')
  .regex(/[A-Za-z]/, 'Password needs at least one letter.')
  .regex(/\d/, 'Password needs at least one number.');

const SignupSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required.').max(40),
  lastName: z.string().trim().min(1, 'Last name is required.').max(40),
  email: z.email('Please enter a valid email address.').max(120),
  password: passwordRule,
  referral: z.string().trim().max(20).optional().or(z.literal('')),
  acceptTerms: z.literal(true, { message: 'Please accept the Terms of Use to continue.' }),
  marketing: z.boolean().optional(),
});

router.post('/signup', (req, res) => {
  const body = parse(SignupSchema, req.body);
  const id = createUser({ ...body, email: body.email.toLowerCase() });
  const user = findById(id);
  sendMail({
    to: user.email,
    subject: 'Welcome to Coupon Drops 🎟',
    body: `Hi ${user.first_name},\n\nYour account is ready and 1000 welcome points are in your wallet.\nYour referral code is ${user.referral_code}: share it and you both get bonus points.\n\nYour Need. Our Chore.\nThe Coupon Drops team`,
  });
  setSessionCookie(res, user, { remember: true });
  res.status(201).json({ user: profileView(user) });
});

const LoginSchema = z.object({
  email: z.email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
  remember: z.boolean().optional(),
});

router.post('/login', (req, res) => {
  const { email, password, remember } = parse(LoginSchema, req.body);
  const user = findByEmail(email.toLowerCase());
  // Same message for unknown email and wrong password (no account enumeration).
  if (!user || !checkPassword(password, user.password_hash)) throw unauthorized('Incorrect email or password.');
  if (user.totp_secret) {
    return res.json({ twoFactorRequired: true, twoFactorToken: signTwoFactorToken(user, remember) });
  }
  setSessionCookie(res, user, { remember });
  res.json({ user: profileView(user) });
});

/** Second login step when two-factor authentication is on. */
router.post('/login/2fa', (req, res) => {
  const { token, code } = parse(z.object({ token: z.string().min(10), code: z.string().trim() }), req.body);
  const pending = verifyTwoFactorToken(token);
  if (!pending) throw unauthorized('Your sign-in step expired. Please log in again.');
  const user = findById(pending.sub);
  if (!user?.totp_secret || !verifyTotp(decryptText(user.totp_secret), code)) {
    throw unauthorized('That code is not correct. Check your authenticator app and try again.');
  }
  setSessionCookie(res, user, { remember: pending.remember });
  res.json({ user: profileView(user) });
});

router.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  res.json({ user: req.user ? profileView(req.user) : null });
});

/* ===== Forgot / reset password ===== */
const RESET_MINUTES = 30;

router.post('/forgot', (req, res) => {
  const { email } = parse(z.object({ email: z.email('Please enter a valid email address.') }), req.body);
  const user = findByEmail(email.toLowerCase());
  if (user) {
    const token = crypto.randomBytes(32).toString('base64url');
    const expires = new Date(Date.now() + RESET_MINUTES * 60_000).toISOString();
    run('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)', user.id, sha256(token), expires);
    const origin = `${req.protocol}://${req.get('host')}`;
    sendMail({
      to: user.email,
      subject: 'Reset your Coupon Drops password',
      body: `Hi ${user.first_name},\n\nUse this link to choose a new password (valid for ${RESET_MINUTES} minutes):\n${origin}/#/reset?token=${token}\n\nIf you didn't ask for this, you can ignore this email.`,
    });
  }
  // Same answer either way, so the form can't be used to discover accounts.
  res.json({ ok: true, message: 'If an account exists for that email, a reset link is on its way.' });
});

router.post('/reset', (req, res) => {
  const { token, password } = parse(z.object({ token: z.string().min(20, 'This reset link is invalid.'), password: passwordRule }), req.body);
  const user = transaction(() => {
    const row = get('SELECT * FROM password_resets WHERE token_hash = ?', sha256(token));
    if (!row || row.used_at || row.expires_at < nowIso()) throw badRequest('This reset link is invalid or has expired. Please request a new one.');
    run('UPDATE password_resets SET used_at = ? WHERE id = ?', nowIso(), row.id);
    run('UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?', hashPassword(password), row.user_id);
    return findById(row.user_id);
  });
  notify(user.id, { type: 'warning', title: 'Password changed', body: 'Your password was reset and other sessions were signed out.' });
  setSessionCookie(res, user);
  res.json({ user: profileView(user) });
});

export default router;
