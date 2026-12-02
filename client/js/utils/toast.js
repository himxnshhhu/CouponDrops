/**
 * Toast notifications.
 * type: 'success' (green), 'error' (red) or '' (dark, neutral).
 */

const TOAST_DURATION = 3200;
let hideTimer = null;

export function showToast(msg, type = '') {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'toast' + (type ? ' ' + type : '');
  // Force a reflow so a toast fired while another is showing re-animates.
  void t.offsetWidth;
  t.classList.add('show');
  // The original never cleared the previous timer, so a second toast could be
  // hidden early by the first one's timeout.
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => t.classList.remove('show'), TOAST_DURATION);
}
