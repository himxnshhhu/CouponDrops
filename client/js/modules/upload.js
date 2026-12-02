/**
 * Upload a Coupon — the server encrypts the code, rejects duplicates and puts
 * the coupon in the moderation queue. Once an admin approves it, the uploader
 * earns its points value every time someone buys it.
 */
import { GET, POST } from '../api.js';
import { byId, debounce, readFields, validateFields, resetFields, withBusy } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';

export async function handleUpload(btn) {
  const form = byId('upload-form');
  const result = validateFields(form);
  if (!result.ok) { showToast(result.message, 'error'); return; }
  await withBusy(btn, async () => {
    try {
      const r = await POST('/coupons', readFields(form));
      showToast(`🎉 Coupon submitted for review! You'll earn ~${r.estimatedPoints} pts each time it's used.`, 'success');
      resetFields(form);
      updateUploadEstimate();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

/** Live points estimate as the uploader types the discount (server formula). */
export const updateUploadEstimate = debounce(async () => {
  const disc = byId('upload-form')?.querySelector('[data-field="disc"]')?.value.trim() || '';
  const out = byId('upload-estimate');
  const sub = byId('upload-estimate-sub');
  if (!out) return;
  if (!disc) { out.textContent = '+80–150 pts'; sub.textContent = 'Type the discount to see your estimate'; return; }
  try {
    const e = await GET('/coupons/estimate?disc=' + encodeURIComponent(disc));
    out.textContent = `+${e.pts} pts`;
    sub.textContent = `Listed at ${e.cost} pts · saves buyers about ₹${e.estSaving}`;
  } catch { /* keep the previous estimate */ }
}, 300);
