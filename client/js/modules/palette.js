/**
 * Command palette (Ctrl+K / ⌘K): jump to any page or coupon by typing.
 * Arrow keys move, Enter opens, Escape closes.
 */
import { state } from '../state.js';
import { showPage } from '../navigation.js';
import { byId, esc } from '../utils/helpers.js';
import { loadCatalogue } from './shop.js';
import { openPurchase } from './purchase.js';
import { toggleTheme } from './theme.js';
import { openChat } from './chatbot.js';
import { ico, catIcon } from '../utils/icons.js';

const PAGES = [
  ['home', 'Home', () => showPage('home')],
  ['bag', 'Shop: browse coupons', () => showPage('shop')],
  ['swap', 'Swap coupons', () => showPage('swap')],
  ['cart', 'Cart', () => showPage('cart')],
  ['wallet', 'Wallet', () => showPage('wallet')],
  ['chart', 'Dashboard', () => showPage('dashboard')],
  ['upload', 'Upload a coupon', () => showPage('upload')],
  ['lock', 'KYC verification', () => showPage('kyc')],
  ['flag', 'Report an issue', () => showPage('report')],
  ['sliders', 'Settings', () => showPage('admin')],
  ['wrench', 'Admin console', () => showPage('console'), 'admin'],
  ['bot', 'Ask DropBot', () => openChat()],
  ['contrast', 'Toggle dark mode', () => toggleTheme()],
  ['info', 'About us', () => showPage('about')],
  ['shield', 'Privacy policy', () => showPage('privacy')],
  ['clipboard', 'Terms of use', () => showPage('terms')],
];

let results = [];
let index = 0;

function search(q) {
  const query = q.trim().toLowerCase();
  const pages = PAGES.filter(p => (!p[3] || state.user?.role === p[3]) && p[1].toLowerCase().includes(query))
    .map(([icon, label, run]) => ({ icon: ico(icon), label, hint: 'Page', run }));
  const coupons = state.coupons.filter(c => !query || `${c.brand} ${c.cat} ${c.disc}`.toLowerCase().includes(query))
    .slice(0, query ? 8 : 4)
    .map(c => ({ icon: catIcon(c.cat), label: `${c.brand} · ${c.disc}`, hint: `${c.cost} pts`, run: () => openPurchase(c.id) }));
  return [...pages, ...coupons].slice(0, 12);
}

function render() {
  const list = byId('palette-list');
  list.innerHTML = results.length ? results.map((r, i) => `
    <div class="palette-item${i === index ? ' is-active' : ''}" onmousemove="paletteHover(${i})" onclick="paletteRun(${i})" role="option" aria-selected="${i === index}">
      <span class="palette-icon">${r.icon}</span><span class="palette-label">${esc(r.label)}</span><span class="palette-hint">${esc(r.hint)}</span>
    </div>`).join('') : '<div class="palette-empty">No matches</div>';
  list.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
}

export async function openPalette() {
  const el = byId('palette');
  if (!el) return;
  el.classList.add('open');
  const input = byId('palette-input');
  input.value = '';
  results = search('');
  index = 0;
  render();
  setTimeout(() => input.focus(), 30);
  if (!state.coupons.length) {
    await loadCatalogue().catch(() => {});
    results = search(input.value);
    render();
  }
}

export function closePalette() {
  byId('palette')?.classList.remove('open');
}

export function paletteHover(i) {
  if (i !== index) { index = i; render(); }
}

export function paletteRun(i) {
  const r = results[i];
  closePalette();
  r?.run();
}

export function initPalette() {
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      byId('palette')?.classList.contains('open') ? closePalette() : openPalette();
    }
  });
  const el = byId('palette');
  const input = byId('palette-input');
  el?.addEventListener('click', e => { if (e.target === el) closePalette(); });
  input?.addEventListener('input', () => { results = search(input.value); index = 0; render(); });
  input?.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); index = Math.min(results.length - 1, index + 1); render(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); index = Math.max(0, index - 1); render(); }
    if (e.key === 'Enter') { e.preventDefault(); paletteRun(index); }
    if (e.key === 'Escape') closePalette();
  });
}
