/**
 * Shop — coupon marketplace grid, search, category filters and
 * "Recommended for you" (from the API).
 */
import { GET } from '../api.js';
import { state } from '../state.js';
import { showPage } from '../navigation.js';
import { byId, qsa, debounce } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';
import { couponCard, recoCard, skeletonCards } from '../components/templates.js';
import { ico, catIcon } from '../utils/icons.js';

const EMPTY_RESULTS =
  '<div style="grid-column:1/-1;text-align:center;padding:60px 20px;color:var(--muted)"><div style="font-size:48px;margin-bottom:12px;color:var(--muted)">' + ico('search') + '</div><p>No coupons found.</p></div>';

let requestId = 0;

function syncFilterButtons(cat) {
  qsa('.filter-btn').forEach(b => b.classList.toggle('active', b.dataset.filter === cat));
}

/** Filter button handler (shop page). */
export function setFilter(cat, btn) {
  state.ui.shopFilter = cat;
  if (btn) {
    qsa('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  } else {
    syncFilterButtons(cat);
  }
  renderShop();
}

/** Category pill handler (home page): open the shop pre-filtered. */
export function filterShop(cat) {
  state.ui.shopFilter = cat;
  syncFilterButtons(cat);
  showPage('shop');
}

/** Load the full catalogue (used by the swap picker and command palette). */
export async function loadCatalogue() {
  const { coupons } = await GET('/coupons');
  state.coupons = coupons;
  return coupons;
}

export async function renderShop() {
  const grid = byId('shop-grid');
  if (!grid) return;
  const input = byId('shop-search-input');
  const q = input ? input.value.trim() : '';
  const myRequest = ++requestId;
  if (!grid.children.length || grid.querySelector('.skeleton-card')) grid.innerHTML = skeletonCards();

  try {
    const params = new URLSearchParams({ q, cat: state.ui.shopFilter });
    const { coupons } = await GET('/coupons?' + params);
    if (myRequest !== requestId) return; // a newer search finished first
    grid.innerHTML = coupons.length ? coupons.map(couponCard).join('') : EMPTY_RESULTS;
    if (!q && state.ui.shopFilter === 'All') state.coupons = coupons;
  } catch (err) {
    grid.innerHTML = EMPTY_RESULTS;
    showToast(err.message, 'error');
  }
  renderRecommendations();
}

export const renderShopDebounced = debounce(renderShop, 250);

async function renderRecommendations() {
  const wrap = byId('reco-wrap');
  if (!wrap) return;
  if (!state.user) { wrap.hidden = true; return; }
  try {
    const { coupons } = await GET('/coupons/recommendations');
    byId('reco-row').innerHTML = coupons.slice(0, 4).map(recoCard).join('');
    wrap.hidden = !coupons.length;
  } catch {
    wrap.hidden = true;
  }
}
