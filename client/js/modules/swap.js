/**
 * Coupon Swap Market — offer one of your wallet coupons for any coupon in the
 * catalogue. The server prices the swap (pay the difference when trading up,
 * get half back when trading down) and runs it in one transaction. The live
 * feed updates in real time for everyone through Socket.IO.
 */
import { GET, POST } from '../api.js';
import { state, activeWalletItems } from '../state.js';
import { byId, esc, timeAgo, withBusy } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';
import { refreshUser } from '../session.js';
import { loadWallet } from './wallet.js';
import { loadCatalogue } from './shop.js';
import { celebrate } from './motion.js';
import { ico, catIcon } from '../utils/icons.js';

const PLACEHOLDER = {
  offer: '<div style="font-size:36px;margin-bottom:10px;color:var(--green)">' + ico('ticket') + '</div><div style="font-weight:600;font-size:15px;color:var(--dark);margin-bottom:4px">Select a coupon to offer</div><div style="font-size:13px;color:var(--muted)">Pick from your wallet</div>',
  want: '<div style="font-size:36px;margin-bottom:10px;color:var(--green)">' + ico('search') + '</div><div style="font-weight:600;font-size:15px;color:var(--dark);margin-bottom:4px">Choose what you want</div><div style="font-size:13px;color:var(--muted)">Browse available swaps</div>',
};

const EMPTY_OFFER_POOL =
  '<div style="text-align:center;padding:40px;color:var(--muted)"><div style="font-size:36px;margin-bottom:10px;color:var(--muted)">' + ico('wallet') + '</div><p>No coupons in wallet.<br>Buy some first!</p><button class="btn btn-primary" style="margin-top:14px" onclick="closeSwapModal();showPage(\'shop\')">Browse Shop</button></div>';

const selectionTemplate = c =>
  `<div class="swap-item-icon" style="font-size:32px;margin-bottom:8px">${esc(c.icon)}</div><div style="font-weight:700;font-size:15px;color:var(--dark);margin-bottom:4px">${esc(c.brand)}</div><div style="font-size:13px;color:var(--muted)">${esc(c.disc)}</div><span class="badge badge-green" style="margin-top:8px">${c.pts} pts</span>`;

let feedItems = [];

function renderSelection(side) {
  const el = byId(side === 'offer' ? 'swap-offer-display' : 'swap-want-display');
  if (!el) return;
  const c = state.swap[side];
  el.innerHTML = c ? selectionTemplate(c) : PLACEHOLDER[side];
  el.classList.toggle('filled', !!c);
}

/** Show what the swap will cost once both sides are picked. */
async function renderQuote() {
  const box = byId('swap-quote');
  if (!box) return;
  const { offer, want } = state.swap;
  if (!offer || !want) { box.hidden = true; return; }
  try {
    const q = await GET(`/swaps/quote?offerItemId=${offer.itemId}&wantCouponId=${want.id}`);
    box.hidden = false;
    box.className = 'swap-quote' + (q.delta > 0 ? ' is-pay' : q.delta < 0 ? ' is-get' : '');
    box.innerHTML = q.delta > 0
      ? `You pay <strong>${q.delta} pts</strong> (${q.wanted} − ${q.offered} pts)`
      : q.delta < 0 ? `You get <strong>${-q.delta} pts</strong> back` : 'Even swap, no points change hands';
  } catch (err) {
    box.hidden = false;
    box.className = 'swap-quote is-error';
    box.textContent = err.message;
  }
}

/** Called whenever the swap page is shown. */
export async function initSwap() {
  await Promise.all([loadWallet(), state.coupons.length ? null : loadCatalogue(), loadFeed()]);
  if (state.swap.offer && !activeWalletItems().some(i => i.itemId === state.swap.offer.itemId)) {
    state.swap.offer = null;
  }
  renderSelection('offer');
  renderSelection('want');
  renderQuote();
}

export function openSwapSelectModal(mode) {
  state.swap.mode = mode;
  const modal = byId('swap-modal');
  const list = byId('swap-modal-list');
  if (!modal || !list) return;
  byId('swap-modal-title').textContent = mode === 'offer' ? 'Select Coupon to Offer' : 'Select Coupon You Want';

  if (mode === 'offer') {
    const pool = activeWalletItems();
    list.innerHTML = pool.length ? pool.map(c => `
      <div class="swap-item${state.swap.offer?.itemId === c.itemId ? ' selected' : ''}" onclick="selectSwapItem(${c.itemId},'offer')">
        <div class="swap-item-icon">${esc(c.icon)}</div>
        <div><div class="swap-item-name">${esc(c.brand)}</div><div class="swap-item-sub">${esc(c.disc)} · ${esc(c.cat)}</div></div>
        <div class="swap-item-pts">${c.pts} pts</div>
      </div>`).join('') : EMPTY_OFFER_POOL;
  } else {
    const owned = new Set(activeWalletItems().map(i => i.couponId));
    list.innerHTML = state.coupons.filter(c => !owned.has(c.id)).map(c => `
      <div class="swap-item${state.swap.want?.id === c.id ? ' selected' : ''}" onclick="selectSwapItem(${c.id},'want')">
        <div class="swap-item-icon">${esc(c.icon)}</div>
        <div><div class="swap-item-name">${esc(c.brand)}</div><div class="swap-item-sub">${esc(c.disc)} · ${esc(c.cat)}</div></div>
        <div class="swap-item-pts">${c.pts} pts</div>
      </div>`).join('');
  }
  modal.classList.add('open');
}

export function selectSwapItem(id, mode) {
  if (mode === 'offer') state.swap.offer = activeWalletItems().find(i => i.itemId === id) || null;
  else state.swap.want = state.coupons.find(c => c.id === id) || null;
  renderSelection(mode);
  closeSwapModal();
  renderQuote();
}

export function closeSwapModal() {
  byId('swap-modal')?.classList.remove('open');
}

export async function executeSwap(btn) {
  const { offer, want } = state.swap;
  if (!offer || !want) { showToast('Please select both coupons for the swap.', 'error'); return; }
  await withBusy(btn, async () => {
    try {
      const r = await POST('/swaps', { offerItemId: offer.itemId, wantCouponId: want.id });
      state.swap.offer = null;
      state.swap.want = null;
      renderSelection('offer');
      renderSelection('want');
      renderQuote();
      celebrate();
      const pts = r.delta > 0 ? ` (−${r.delta} pts)` : r.delta < 0 ? ` (+${-r.delta} pts)` : '';
      showToast(`🔄 Swapped ${r.offered.brand} for ${r.received.brand}${pts}. Check your wallet.`, 'success');
      await Promise.all([refreshUser(), loadWallet(), loadFeed()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function loadFeed() {
  try {
    feedItems = (await GET('/swaps/feed')).feed;
  } catch { /* feed is decorative; keep the last copy */ }
  renderLiveFeed();
}

/** A swap event pushed by the server (Socket.IO). */
export function addFeedItem(event) {
  if (feedItems.some(f => f.id === event.id)) return;
  feedItems.unshift(event);
  feedItems = feedItems.slice(0, 8);
  renderLiveFeed(true);
}

export function renderLiveFeed(highlightFirst = false) {
  const list = byId('live-feed-list');
  if (!list) return;
  list.innerHTML = feedItems.map((item, i) => `
    <div class="feed-item${highlightFirst && i === 0 ? ' is-new' : ''}">
      <span style="font-size:16px">${ico('swap')}</span>
      <span style="flex:1">${esc(item.msg)}</span>
      <span style="font-size:11px">${timeAgo(item.createdAt)}</span>
    </div>`).join('');
}

/** Swap modal closes on backdrop click and Escape. */
export function initSwapModal() {
  const modal = byId('swap-modal');
  if (!modal) return;
  modal.addEventListener('click', e => { if (e.target === modal) closeSwapModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSwapModal(); });
}
