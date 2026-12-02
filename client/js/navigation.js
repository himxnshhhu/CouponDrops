/**
 * Page navigation, the top-bar "more" (⋯) menu and URL routing.
 *
 * Pages are <div class="page" id="page-NAME"> containers; showPage('NAME')
 * activates one. Feature modules register render hooks with onPageShow()
 * (wired up in app.js) so this file never imports a feature module.
 *
 * URLs: each page gets a hash route (#/shop, #/wallet …) so the browser's
 * back/forward buttons and bookmarks work. Plain anchors such as #pp1 in the
 * legal pages are left alone.
 */
import { state } from './state.js';
import { byId, qsa } from './utils/helpers.js';
import { showToast } from './utils/toast.js';

const pageHooks = new Map();

/** Everything needs an account except these pages. */
const PUBLIC = new Set(['login', 'signup', 'reset', 'privacy', 'terms']);
const ADMIN_ONLY = new Set(['console']);

/** Run `fn` every time page `page` is shown. */
export function onPageShow(page, fn) {
  if (!pageHooks.has(page)) pageHooks.set(page, []);
  pageHooks.get(page).push(fn);
}

export const currentPage = () => (document.querySelector('.page.active')?.id || 'page-home').replace('page-', '');

export function showPage(page, { fromHistory = false } = {}) {
  const target = byId('page-' + page);
  if (!target) {
    console.warn(`[navigation] Unknown page "${page}"`);
    return;
  }
  if (!PUBLIC.has(page) && !state.user) {
    if (page !== 'home') { state.ui.pendingPage = page; showToast('Please log in or create an account to continue.', ''); }
    page = 'login';
  } else if (ADMIN_ONLY.has(page) && state.user?.role !== 'admin') {
    showToast('Admins only.', 'error');
    return;
  }
  const el = byId('page-' + page);
  qsa('.page').forEach(p => p.classList.remove('active'));
  el.classList.add('active');

  qsa('.nav-links a, .bottom-nav a').forEach(a => a.classList.remove('active'));
  byId('nav-' + page)?.classList.add('active');
  byId('bnav-' + page)?.classList.add('active');

  if (!fromHistory && location.hash !== '#/' + page) history.pushState({ page }, '', '#/' + page);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  (pageHooks.get(page) || []).forEach(fn => {
    try {
      const r = fn();
      if (r && typeof r.catch === 'function') r.catch(err => showToast(err.message, 'error'));
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
  closeMoreMenu();
}

/** Page named in the URL hash (#/wallet → 'wallet'), if any. */
export function pageFromHash() {
  const m = location.hash.match(/^#\/([\w-]+)/);
  return m && byId('page-' + m[1]) ? m[1] : null;
}

/* ===== MORE MENU ===== */
export function toggleMoreMenu() {
  byId('more-dropdown')?.classList.toggle('open');
}

export function closeMoreMenu() {
  byId('more-dropdown')?.classList.remove('open');
}

/** Close menus on outside clicks / Escape; route on back/forward. Call once. */
export function initNavigation() {
  document.addEventListener('click', e => {
    const wrap = byId('more-menu-wrap');
    if (wrap && !wrap.contains(e.target)) closeMoreMenu();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeMoreMenu();
  });
  window.addEventListener('popstate', () => {
    const page = pageFromHash();
    if (page && page !== currentPage()) showPage(page, { fromHistory: true });
  });
}
