/**
 * Shopping cart — stored on the server per user. Checkout is all-or-nothing:
 * the server either buys every coupon in one transaction or none of them.
 */
import { GET, POST, DELETE } from '../api.js';
import { state } from '../state.js';
import { showPage } from '../navigation.js';
import { byId, esc, plural, withBusy } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';
import { refreshUser } from '../session.js';
import { loadWallet } from './wallet.js';
import { celebrate } from './motion.js';
import { ico, catIcon } from '../utils/icons.js';

const EMPTY_CART =
  `<div class="empty-cart"><div class="empty-icon">${ico('cart')}</div><h3 style="font-family:var(--font-display);font-size:22px;font-weight:800;color:var(--dark);margin-bottom:8px">Your cart is empty</h3><p style="margin-bottom:24px;font-size:14px">Browse coupons and add them to your cart.</p><button class="btn btn-primary" onclick="showPage('shop')">Browse Coupons →</button></div>`;

function setCart(cart) {
  state.cart = cart;
  updateCartCount();
}

export async function loadCart() {
  if (!state.user) return setCart({ items: [], total: 0 });
  setCart(await GET('/cart'));
}

export async function addToCart(id) {
  if (!state.user) {
    state.ui.pendingPage = 'shop';
    showToast('Log in to add coupons to your cart.', '');
    showPage('login');
    return;
  }
  try {
    setCart(await POST('/cart', { couponId: id }));
    showToast('Added to cart!', 'success');
  } catch (err) {
    showToast(err.message, err.status === 409 ? '' : 'error');
  }
}

export async function removeFromCart(id) {
  setCart(await DELETE(`/cart/${id}`));
  renderCart();
  showToast('Removed from cart', '');
}

export function updateCartCount() {
  const el = byId('cart-count');
  if (el) {
    el.textContent = state.cart.items.length;
    el.hidden = state.cart.items.length === 0;
  }
}

export async function renderCart() {
  const wrap = byId('cart-content');
  if (!wrap) return;
  await loadCart();
  const { items, total } = state.cart;
  if (!items.length) {
    wrap.innerHTML = EMPTY_CART;
    return;
  }
  const balance = state.user?.points ?? 0;
  const short = total > balance;
  wrap.innerHTML = `
    <div class="cart-layout">
      <div>
        <div style="font-size:14px;color:var(--muted);margin-bottom:16px">${items.length} ${plural(items.length, 'item')} in your cart</div>
        <div class="cart-items">${items.map(c => `
          <div class="cart-item${c.available ? '' : ' is-unavailable'}">
            <div class="cart-item-icon">${esc(c.icon)}</div>
            <div class="cart-item-info">
              <div class="cart-item-name">${esc(c.brand)} · ${esc(c.disc)}</div>
              <div class="cart-item-sub">${esc(c.cat)} · ${c.available ? `Expires ${esc(c.exp)}` : 'No longer available'}</div>
            </div>
            <div class="cart-item-price">${c.cost} pts</div>
            <button class="cart-remove" onclick="removeFromCart(${c.id})" aria-label="Remove ${esc(c.brand)} from cart">${ico('x')}</button>
          </div>`).join('')}
        </div>
      </div>
      <div class="cart-summary">
        <h3>Order Summary</h3>
        ${items.map(c => `<div class="summary-row"><span>${esc(c.brand)}</span><span>${c.cost} pts</span></div>`).join('')}
        <div class="summary-row"><span>Platform fee</span><span>Free</span></div>
        <div class="summary-row total"><span>Total</span><span>${total} pts</span></div>
        <div class="summary-row" style="margin-top:6px"><span>Your balance</span><span style="color:${short ? 'var(--danger)' : 'var(--muted)'}">${balance} pts</span></div>
        <button class="btn btn-primary btn-full" style="margin-top:18px;font-size:15px;padding:13px" onclick="checkoutCart(this)"${short ? ' disabled' : ''}>Checkout · ${total} pts →</button>
        ${short ? `<div style="font-size:12px;color:var(--danger);text-align:center;margin-top:8px">You need ${total - balance} more pts. Remove an item or earn points by uploading coupons.</div>` : ''}
        <button class="btn btn-outline btn-full" style="margin-top:10px" onclick="showPage('shop')">Continue Shopping</button>
        <div style="font-size:12px;color:var(--muted);text-align:center;margin-top:14px">${ico('lock')} All codes revealed after checkout</div>
      </div>
    </div>`;
}

export async function checkoutCart(btn) {
  await withBusy(btn, async () => {
    try {
      const r = await POST('/cart/checkout');
      celebrate();
      showToast(`🎉 Purchase complete! ${r.count} ${plural(r.count, 'code')} added to your wallet.`, 'success');
      await Promise.all([refreshUser(), loadWallet()]);
      await renderCart();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
