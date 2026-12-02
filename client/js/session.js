/**
 * Session: who is logged in, and keeping every part of the UI that depends on
 * it (navbar, counters, theme) in sync.
 */
import { GET, POST, onUnauthorized } from './api.js';
import { state } from './state.js';
import { showPage, currentPage } from './navigation.js';
import { byId, qsa } from './utils/helpers.js';
import { showToast } from './utils/toast.js';
import { applyTheme } from './modules/theme.js';
import { ico } from './utils/icons.js';

const listeners = new Set();
/** Run `fn(user)` whenever the user logs in or out. */
export const onSessionChange = fn => listeners.add(fn);

export async function loadSession() {
  try {
    const [{ user }, config] = await Promise.all([GET('/auth/me'), GET('/config')]);
    state.config = config;
    setUser(user);
  } catch (err) {
    setUser(null);
    throw err;
  }
}

export function setUser(user) {
  state.user = user;
  if (!user) {
    state.cart = { items: [], total: 0 };
    state.wallet = { summary: null, items: [] };
  }
  renderAuthUi();
  if (user) applyTheme(user.prefs.theme, { persist: false });
  listeners.forEach(fn => fn(user));
}

/** Toggle logged-in/logged-out elements: [data-auth="in"|"out"|"admin"]. */
function renderAuthUi() {
  const u = state.user;
  document.body.classList.toggle('logged-in', !!u);
  qsa('[data-auth="in"]').forEach(el => { el.hidden = !u; });
  qsa('[data-auth="out"]').forEach(el => { el.hidden = !!u; });
  qsa('[data-auth="admin"]').forEach(el => { el.hidden = u?.role !== 'admin'; });
  const avatar = byId('nav-avatar');
  if (avatar && u) {
    avatar.innerHTML = u.avatarUrl ? `<img src="${u.avatarUrl}" alt="">` : (u.firstName[0] || '?').toUpperCase();
    avatar.title = `@${u.username} · ${u.points} pts`;
  }
  const sideAvatar = byId('admin-sidebar-avatar');
  if (sideAvatar && u) sideAvatar.innerHTML = u.avatarUrl ? `<img src="${u.avatarUrl}" alt="">` : ico('user');
  const name = byId('admin-sidebar-name');
  if (name && u) name.textContent = `${u.firstName} ${u.lastName}`;
  const role = byId('admin-sidebar-role');
  if (role && u) role.textContent = `${u.role === 'admin' ? 'Admin' : 'Member'} · ${u.kycStatus === 'approved' ? 'Verified' : 'KYC ' + u.kycStatus}`;
}

/** Refresh the cached profile (points, trust score…) after an action. */
export async function refreshUser() {
  if (!state.user) return;
  const { user } = await GET('/auth/me');
  state.user = user;
  renderAuthUi();
  listeners.forEach(fn => fn(user));
}

/** After login/signup: go where the user was heading, else the dashboard. */
export function afterLogin() {
  const next = state.ui.pendingPage || 'dashboard';
  state.ui.pendingPage = null;
  showPage(next);
}

export async function logout() {
  await POST('/auth/logout').catch(() => {});
  setUser(null);
  showToast('Logged out. See you soon!', '');
  showPage('home');
}

onUnauthorized(() => {
  if (!state.user) return;
  setUser(null);
  showToast('Your session expired. Please log in again.', 'error');
  state.ui.pendingPage = currentPage();
  showPage('login');
});
