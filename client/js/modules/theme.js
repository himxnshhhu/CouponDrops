/**
 * Light / dark theme. The choice is cached in localStorage (so the page opens
 * in the right theme) and, for logged-in users, saved to their account.
 * Without a saved choice the original light design is used.
 */
import { PATCH } from '../api.js';
import { state } from '../state.js';
import { byId } from '../utils/helpers.js';
import { loadJSON, saveJSON } from '../utils/storage.js';
import { refreshChartColors } from './dashboard.js';
import { ico, catIcon } from '../utils/icons.js';

export const currentTheme = () => document.documentElement.dataset.theme || 'light';

export function initialTheme() {
  // Light (the original design) unless the visitor picked dark before.
  applyTheme(loadJSON('theme', 'light'), { persist: false });
}

export function applyTheme(theme, { persist = true } = {}) {
  const root = document.documentElement;
  if (persist && root.dataset.theme !== theme) {
    root.classList.add('theme-anim');
    setTimeout(() => root.classList.remove('theme-anim'), 450);
  }
  root.dataset.theme = theme;
  saveJSON('theme', theme);
  const item = byId('theme-toggle-item');
  if (item) item.innerHTML = theme === 'dark' ? `${ico('sun')} Light mode` : `${ico('moon')} Dark mode`;
  const toggle = byId('pref-dark');
  if (toggle) toggle.checked = theme === 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0c130f' : '#1a7a4a');
  refreshChartColors();
  if (persist && state.user && state.user.prefs.theme !== theme) {
    state.user.prefs.theme = theme;
    PATCH('/account/preferences', { theme }).catch(() => {});
  }
}

export function toggleTheme() {
  applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
}
