/**
 * Purchase / coupon detail page.
 *
 * Payment with points is real (debited from the ledger). "UPI / Card" is a
 * SIMULATED payment: the UPI ID is format-checked and nothing is charged.
 * After purchase the server returns the code, revealed with a scratch card.
 */
import { GET, POST } from '../api.js';
import { state } from '../state.js';
import { showPage } from '../navigation.js';
import { byId, esc, formatPts, isValidUpi, markInvalid, qsa, withBusy } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';
import { refreshUser } from '../session.js';
import { loadWallet } from './wallet.js';
import { loadCart } from './cart.js';
import { mountScratchCard } from './scratch.js';
import { celebrate } from './motion.js';
import { ico, catIcon } from '../utils/icons.js';

function purchaseTemplate(c, owned) {
  const balance = state.user ? formatPts(state.user.points) : 'Log in to see';
  return `
    <div>
      <div class="purchase-coupon-card">
        <div class="pcc-brand">
          <div class="pcc-icon">${esc(c.icon)}</div>
          <div><div class="pcc-name">${esc(c.brand)}</div><div class="pcc-cat">${esc(c.cat)}${c.uploader ? ` · uploaded by ${esc(c.uploader)}` : ''}</div></div>
        </div>
        <div class="pcc-code-box" id="pcc-code-box">
          <div class="pcc-code" id="reveal-code">${'•'.repeat(9)}</div>
          <div class="pcc-code-hint" id="reveal-hint">${owned ? 'You already own this. Your code is in your Wallet' : 'Complete purchase to reveal code'}</div>
        </div>
        <div class="pcc-meta">
          <div class="pcc-meta-item"><label>Discount</label><span>${esc(c.disc)}</span></div>
          <div class="pcc-meta-item"><label>Expires</label><span>${esc(c.exp)}</span></div>
          <div class="pcc-meta-item"><label>Points required</label><span>${c.cost} pts</span></div>
          <div class="pcc-meta-item"><label>You earn back</label><span>+${Math.floor(c.pts * 0.1)} pts</span></div>
          ${c.successRate !== null ? `<div class="pcc-meta-item"><label>Community</label><span>${ico('check')} ${c.successRate}% worked (${c.votes})</span></div>` : ''}
          <div class="pcc-meta-item"><label>Redeemed</label><span>${c.purchases} times</span></div>
        </div>
        <div style="margin-top:18px;padding-top:18px;border-top:1px solid rgba(255,255,255,0.1);font-size:13px;color:rgba(255,255,255,0.45)">${esc(c.desc)}</div>
      </div>
      <div style="margin-top:14px;display:flex;gap:10px">
        <button class="btn btn-outline btn-full" onclick="addToCart(${c.id})">${ico('cart')} Add to Cart</button>
        <button class="btn" style="border:1.5px solid var(--danger);color:var(--danger);background:transparent;border-radius:10px;padding:9px 14px;cursor:pointer;font-family:var(--font-body)" onclick="showPage('report')" title="Report this coupon" aria-label="Report this coupon">🚩</button>
      </div>
    </div>
    <div class="purchase-form-card">
      <h2>Get this coupon</h2>
      <p>Choose your payment method and reveal the code instantly.</p>
      <div class="pts-balance-box">
        <span class="pts-balance-label">Your points balance</span>
        <span class="pts-balance-val" id="purchase-balance">${balance}</span>
      </div>
      <div style="font-size:13px;font-weight:600;color:var(--text);margin-bottom:10px">Payment method</div>
      <div class="payment-opts">
        <div class="pay-opt selected" onclick="selectPay(this,'points')">${ico('star')} Points (${c.cost} pts)</div>
        <div class="pay-opt" onclick="selectPay(this,'upi')">${ico('card')} UPI / Card</div>
      </div>
      <div class="form-group" id="upi-field" style="display:none">
        <label class="form-label">UPI ID</label>
        <input class="form-input" type="text" id="upi-input" placeholder="yourname@upi">
        <div class="form-hint">Demo payment. Nothing is charged.</div>
      </div>
      <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:14px 16px;margin-bottom:18px">
        <div style="display:flex;justify-content:space-between;font-size:13px;color:var(--muted);margin-bottom:8px"><span>Coupon</span><span>${esc(c.brand)} · ${esc(c.disc)}</span></div>
        <div style="display:flex;justify-content:space-between;font-size:13px;color:var(--muted);margin-bottom:8px"><span>Platform fee</span><span>Free</span></div>
        <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:700;color:var(--dark);border-top:1px solid var(--border);padding-top:10px;margin-top:4px"><span>Total</span><span style="color:var(--green)" id="purchase-total">${c.cost} pts</span></div>
      </div>
      <button class="btn btn-primary btn-full" style="font-size:15px;padding:13px;margin-bottom:12px" id="purchase-btn" onclick="completePurchase(this)"${owned ? ' disabled' : ''}>${owned ? 'Already in your wallet' : 'Purchase &amp; Reveal Code →'}</button>
      <div style="font-size:12px;color:var(--muted);text-align:center">${ico('lock')} Secure transaction · Code revealed instantly</div>
    </div>
  `;
}

export async function openPurchase(id) {
  try {
    const { coupon, owned } = await GET(`/coupons/${id}`);
    state.ui.selectedCoupon = coupon;
    state.ui.paymentMethod = 'points';
    const content = byId('purchase-content');
    if (content) content.innerHTML = purchaseTemplate(coupon, owned);
    showPage('purchase');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

export function selectPay(el, type) {
  qsa('.pay-opt').forEach(o => o.classList.remove('selected'));
  el.classList.add('selected');
  state.ui.paymentMethod = type;
  const upi = byId('upi-field');
  if (upi) upi.style.display = type === 'upi' ? 'block' : 'none';
  const total = byId('purchase-total');
  const c = state.ui.selectedCoupon;
  if (total && c) total.textContent = type === 'upi' ? `₹${Math.ceil(c.cost / state.config.pointsPerRupee)} (demo)` : `${c.cost} pts`;
}

export async function completePurchase(btn) {
  const c = state.ui.selectedCoupon;
  if (!c) return;
  if (!state.user) {
    state.ui.pendingPage = 'shop';
    showToast('Log in to buy coupons.', '');
    showPage('login');
    return;
  }
  const body = { couponId: c.id, method: state.ui.paymentMethod };
  if (body.method === 'upi') {
    const input = byId('upi-input');
    if (!input || !isValidUpi(input.value)) {
      markInvalid(input);
      input?.focus();
      showToast('Please enter a valid UPI ID (e.g. yourname@upi).', 'error');
      return;
    }
    body.upiId = input.value.trim();
  }

  await withBusy(btn, async () => {
    try {
      const r = await POST('/purchases', body);
      const code = byId('reveal-code');
      code.textContent = r.code;
      byId('reveal-hint').textContent = 'Scratch to reveal your code';
      mountScratchCard(byId('pcc-code-box'), () => {
        code.classList.add('revealed');
        const r = code.getBoundingClientRect();
        celebrate(r.left + r.width / 2, r.top + r.height / 2);
        byId('reveal-hint').textContent = 'Code revealed! Copy and use it now. It is saved in your Wallet.';
      });
      showToast(`🎉 Purchased! +${r.cashback} pts cashback. Scratch the card to reveal your code.`, 'success');
      await Promise.all([refreshUser(), loadWallet(), loadCart()]);
      byId('purchase-balance').textContent = formatPts(r.balance);
      setTimeout(() => {
        const b = byId('purchase-btn');
        if (b) { b.disabled = true; b.innerHTML = `${ico('check')} Added to your wallet`; }
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
