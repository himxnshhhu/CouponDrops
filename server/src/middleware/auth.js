/**
 * Authentication: a signed JWT in an httpOnly, SameSite=Lax cookie.
 * JavaScript in the page cannot read the token (protects against XSS theft),
 * and SameSite stops other sites from sending it (CSRF protection).
 *
 * Each token carries the user's session_version; changing or resetting the
 * password increments it, which signs out every other session.
 * "Remember me" → a 30-day cookie; otherwise a browser-session cookie.
 */
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { forbidden, unauthorized } from '../lib/http.js';
import { findById } from '../services/users.js';

export const COOKIE = 'cd_session';
const REMEMBER_DAYS = 30;

export function signToken(user, { remember = false } = {}) {
  return jwt.sign(
    { sub: user.id, role: user.role, sv: user.session_version ?? 0 },
    config.jwtSecret,
    { expiresIn: remember ? `${REMEMBER_DAYS}d` : '1d' },
  );
}

/** True when the request comes from an allowed separate frontend (e.g. GitHub Pages). */
export const isCrossSite = req => Boolean(req?.headers?.origin) && config.clientOrigins.includes(req.headers.origin);

export function setSessionCookie(res, user, { remember = false } = {}) {
  const token = signToken(user, { remember });
  const cross = isCrossSite(res.req);
  // A separate frontend can't rely on cookies (browsers such as Brave and Safari
  // block third-party cookies), so it also gets the token to send as a header.
  if (cross) res.setHeader('X-Session-Token', token);
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: cross ? 'none' : 'lax',
    secure: cross || process.env.COOKIE_SECURE === 'true', // set when served over HTTPS
    path: '/',
    ...(remember ? { maxAge: REMEMBER_DAYS * 24 * 60 * 60 * 1000 } : {}),
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(COOKIE, { path: '/' });
}

/** Short-lived token proving the password step passed, while a 2FA code is pending. */
export function signTwoFactorToken(user, remember) {
  return jwt.sign({ sub: user.id, purpose: '2fa', remember: !!remember }, config.jwtSecret, { expiresIn: '5m' });
}

export function verifyTwoFactorToken(token) {
  try {
    const p = jwt.verify(token, config.jwtSecret);
    return p.purpose === '2fa' ? p : null;
  } catch {
    return null;
  }
}

/** Resolve a user from a raw token (also used by the Socket.IO handshake). */
export function userFromToken(token) {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.purpose) return null; // 2FA tokens are not sessions
    const user = findById(payload.sub);
    if (!user || (user.session_version ?? 0) !== (payload.sv ?? 0)) return null;
    return user;
  } catch {
    return null;
  }
}

/** Attach req.user when a valid session exists; never rejects. */
export function loadUser(req, _res, next) {
  const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
  req.user = userFromToken(req.cookies?.[COOKIE] || bearer);
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthorized());
  next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== 'admin') return next(forbidden('Admins only.'));
  next();
}
