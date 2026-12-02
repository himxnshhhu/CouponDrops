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

const listeners = new Set();
/** Called with (status) when the server says the session is gone (401). */
export const onUnauthorized = fn => listeners.add(fn);

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the Coupon Drops server. Is it running?');
  }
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
