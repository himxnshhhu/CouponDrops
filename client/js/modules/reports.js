/**
 * Report an Issue — saved on the server with a unique RPT-XXXX reference and
 * reviewed by admins in the Admin Console.
 */
import { POST } from '../api.js';
import { byId, qsa, readFields, validateFields, resetFields, withBusy } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';

export function selectReportType(el) {
  qsa('.report-type').forEach(r => r.classList.remove('selected'));
  el.classList.add('selected');
  el.closest('.report-types')?.classList.remove('is-invalid');
}

export async function submitReport(btn) {
  const wrap = byId('report-form-wrap');
  const selected = document.querySelector('.report-type.selected');
  if (!selected) {
    const types = document.querySelector('.report-types');
    types?.classList.add('is-invalid');
    types?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    showToast('Please choose what you are reporting.', 'error');
    return;
  }
  const result = validateFields(wrap);
  if (!result.ok) { showToast(result.message, 'error'); return; }

  await withBusy(btn, async () => {
    try {
      const r = await POST('/reports', { type: selected.querySelector('.rt-title').textContent.trim(), ...readFields(wrap) });
      byId('report-id-display').textContent = r.ref;
      wrap.style.display = 'none';
      byId('report-success-wrap').style.display = 'block';
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast('Report submitted!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

export function resetReport() {
  const wrap = byId('report-form-wrap');
  wrap.style.display = 'block';
  byId('report-success-wrap').style.display = 'none';
  qsa('.report-type').forEach(r => r.classList.remove('selected'));
  resetFields(wrap);
}
