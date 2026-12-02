/**
 * Wallet — owned coupons (codes decrypted by the server for the owner only),
 * balance, savings, trust score, mark-as-used, community votes, withdrawals.
 */
import { GET, POST } from '../api.js';
import { state } from '../state.js';
import { byId, copyText, esc, formatInr, formatPts, withBusy } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';
import { openModal, closeModal } from './modal.js';
import { refreshUser } from '../session.js';
import { emptyState } from '../components/templates.js';
import { animateNumber } from './motion.js';
import { ico, catIcon } from '../utils/icons.js';

const EMPTY_WALLET = emptyState(ico('wallet'), 'Your wallet is empty', 'Purchase coupons from the shop to see them here.',
  `<button class="btn btn-primary" onclick="showPage('shop')">Browse Coupons →</button>`);

const STATUS_BADGE = {
  active: '',
  used: '<span class="badge badge-blue">Used</span>',
  expired: '<span class="badge badge-danger">Expired</span>',
};

export async function loadWallet() {
  if (!state.user) { state.wallet = { summary: null, items: [] }; updateWalletCount(); return; }
  state.wallet = await GET('/wallet');
  updateWalletCount();
}

/** Refresh every wallet counter: nav badge, wallet stat and dashboard stat. */
export function updateWalletCount() {
  const n = state.wallet.summary?.couponCount ?? 0;
  const badge = byId('wallet-count');
  if (badge) {
    badge.textContent = n;
    badge.hidden = n === 0;
  }
  const wcc = byId('wallet-coupon-count');
  if (wcc) wcc.textContent = n;
}

export async function renderWallet() {
  const container = byId('wallet-coupons-container');
  if (!container) return;
  await loadWallet();
  const { summary, items } = state.wallet;

  animateNumber(byId('wallet-pts-display'), summary.points, v => formatPts(Math.round(v)));
  byId('wallet-inr-display').textContent = `≈ ${formatInr(summary.redeemableInr)} redeemable value`;
  animateNumber(byId('wallet-saved'), summary.savedThisMonth, v => formatInr(Math.round(v)));
  byId('wallet-uploads').textContent = summary.uploads;
  byId('wallet-trust').textContent = `Trust: ${state.user.trustScore}`;

  if (!items.length) {
    container.innerHTML = EMPTY_WALLET;
    return;
  }
  container.innerHTML = `<div class="wallet-coupons-grid">${items.map(c => `
    <div class="wallet-coupon${c.status !== 'active' ? ' is-inactive' : ''}">
      <div class="wc-header">
        <div class="wc-brand"><div class="wc-icon">${esc(c.icon)}</div><div><div class="wc-name">${esc(c.brand)}</div><div style="font-size:11px;color:var(--muted)">${esc(c.cat)}${c.source === 'swap' ? ' · via swap' : ''}</div></div></div>
        ${STATUS_BADGE[c.status] || ''}<span class="badge badge-green">${esc(c.disc)}</span>
      </div>
      <div class="wc-code-revealed">
        <div class="wc-code-text">${esc(c.code)}</div>
        <button class="wc-copy-btn" onclick="copyCode('${esc(c.code)}',this)">${ico('copy')} Copy code</button>
      </div>
      <div class="wc-footer"><span>Expires: ${esc(c.exp)}</span><span>${c.pts} pts value</span></div>
      <div class="wc-actions">
        ${c.status === 'active' ? `<button class="wc-chip" onclick="markUsed(${c.itemId},this)">${ico('check')} Mark as used</button>` : ''}
        <span class="wc-vote-label">Did it work?</span>
        <button class="wc-chip${c.myVote === true ? ' is-on' : ''}" onclick="voteCoupon(${c.couponId},true,this)" aria-label="It worked">${ico('thumbs-up')}</button>
        <button class="wc-chip${c.myVote === false ? ' is-on is-bad' : ''}" onclick="voteCoupon(${c.couponId},false,this)" aria-label="It didn't work">${ico('thumbs-down')}</button>
      </div>
    </div>`).join('')}
  </div>`;
}

export async function copyCode(code, btn) {
  const ok = await copyText(code);
  if (btn) {
    btn.innerHTML = ok ? `${ico('check')} Copied!` : `${ico('copy')} Copy code`;
    setTimeout(() => { btn.innerHTML = `${ico('copy')} Copy code`; }, 2000);
  }
  if (ok) showToast('Code copied: ' + code, 'success');
  else showToast('Could not copy automatically. Please copy ' + code + ' manually.', 'error');
}

export async function markUsed(itemId, btn) {
  await withBusy(btn, async () => {
    try {
      await POST(`/wallet/items/${itemId}/use`);
      showToast('Nice! Marked as used. Your savings stats are updated.', 'success');
      await renderWallet();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

export async function voteCoupon(couponId, worked, btn) {
  await withBusy(btn, async () => {
    try {
      await POST(`/coupons/${couponId}/vote`, { worked });
      showToast(worked ? 'Thanks! Marked as working.' : "Thanks, we've flagged it to the uploader.", 'success');
      await renderWallet();
    } catch (err) { showToast(err.message, 'error'); }
  });
}

/* ===== WITHDRAW (simulated payout) ===== */
export function openWithdraw() {
  const s = state.wallet.summary;
  const min = state.config.minWithdrawalPoints;
  const kyc = state.user?.kycStatus;
  const body = kyc !== 'approved'
    ? `<p style="font-size:14px;color:var(--muted);line-height:1.7;margin-bottom:18px">Withdrawals need approved KYC verification. Your KYC status: <strong>${esc(kyc)}</strong>.</p>
       <button class="btn btn-primary btn-full" onclick="closeModal();showPage('kyc')">Go to KYC Verification →</button>`
    : `<p style="font-size:13px;color:var(--muted);margin-bottom:16px">${state.config.pointsPerRupee} pts = ₹1 · minimum ${min} pts · balance ${formatPts(s.points)}</p>
       <div class="form-group"><label class="form-label">Points to withdraw <span class="req">*</span></label>
         <input class="form-input" type="number" id="withdraw-points" min="${min}" max="${s.points}" step="10" value="${Math.max(min, Math.min(s.points, 1000))}" oninput="updateWithdrawPreview()"></div>
       <div class="pts-balance-box"><span class="pts-balance-label">You receive</span><span class="pts-balance-val" id="withdraw-inr"></span></div>
       <div style="font-size:12px;color:var(--muted);margin-bottom:16px">Demo payout: requests are reviewed in the Admin Console; no real money is transferred.</div>
       <button class="btn btn-primary btn-full" onclick="submitWithdraw(this)">Request withdrawal →</button>`;
  openModal('🏦 Withdraw cashback', body);
  updateWithdrawPreview();
}

export function updateWithdrawPreview() {
  const input = byId('withdraw-points');
  const out = byId('withdraw-inr');
  if (input && out) out.textContent = formatInr(Math.floor((Number(input.value) || 0) / state.config.pointsPerRupee));
}

export async function submitWithdraw(btn) {
  const points = Number(byId('withdraw-points').value);
  await withBusy(btn, async () => {
    try {
      const r = await POST('/wallet/withdraw', { points });
      closeModal();
      showToast(`Withdrawal of ${formatInr(r.amountInr)} requested. We'll notify you when it's processed.`, 'success');
      await refreshUser();
      await renderWallet();
    } catch (err) { showToast(err.message, 'error'); }
  });
}
