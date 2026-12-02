/**
 * API client. All server calls go through api(); errors become ApiError with
 * the server's message, so modules can show it directly in a toast.
 */

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Backend address. Empty when the server also serves this page; set for GitHub Pages. */
const API_BASE = (document.querySelector('meta[name="cd-api"]')?.content || '').trim().replace(/\/$/, '');
export const isRemoteApi = Boolean(API_BASE);
export const apiUrl = path => API_BASE + path;

// A separately hosted frontend can't count on cookies (Brave and Safari block
// third-party cookies), so it keeps the session token and sends it as a header.
const TOKEN_KEY = 'cd_session_token';
export function sessionToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
function saveToken(token) {
  try { token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ }
}
export function authHeaders() {
  const token = isRemoteApi && sessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const listeners = new Set();
/** Called with (status) when the server says the session is gone (401). */
export const onUnauthorized = fn => listeners.add(fn);

// GitHub Pages without API_URL: there is no server to call, so say so plainly.
const PAGES_ONLY = !isRemoteApi && location.hostname.endsWith('github.io');
const PAGES_ONLY_MSG = 'This GitHub Pages copy is not connected to a backend yet, so accounts are unavailable here.';

export async function api(method, path, body) {
  if (PAGES_ONLY) throw new ApiError(0, PAGES_ONLY_MSG);
  let res;
  try {
    res = await fetch(apiUrl('/api' + path), {
      method,
      credentials: isRemoteApi ? 'include' : 'same-origin',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...authHeaders() },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the Coupon Drops server. Is it running?');
  }
  const newToken = res.headers.get('X-Session-Token');
  if (newToken) saveToken(newToken);
  if (res.status === 401 || path === '/auth/logout') saveToken(null);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) listeners.forEach(fn => fn(res.status));
    throw new ApiError(res.status, data.error || `Request failed (${res.status}).`);
  }
  return data;
}

export const GET = path => api('GET', path);
export const POST = (path, body = {}) => api('POST', path, body);
export const PATCH = (path, body) => api('PATCH', path, body);
export const DELETE = (path, body) => api('DELETE', path, body);
