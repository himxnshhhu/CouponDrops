/**
 * Small DOM and form helpers shared by the feature modules.
 */

/** document.getElementById shorthand. */
export const byId = id => document.getElementById(id);

/** querySelectorAll returning an array. */
export const qsa = (selector, root = document) => Array.from(root.querySelectorAll(selector));

/** Random integer in [min, max). */
export const randomInt = (min, max) => Math.floor(min + Math.random() * (max - min));

/** Shuffled copy of an array (same random ordering the original used). */
export const shuffled = arr => [...arr].sort(() => Math.random() - 0.5);

/** Plural suffix helper: plural(2,'item') -> 'items'. */
export const plural = (n, word) => `${word}${n === 1 ? '' : 's'}`;

/** Escape text for safe insertion into HTML (prevents XSS from user content). */
export const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** Delay calls until `ms` have passed without another call. */
export function debounce(fn, ms = 250) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/** "2m ago", "3h ago", "Dec 2". */
export function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const formatPts = n => `${Number(n).toLocaleString('en-IN')} pts`;
export const formatInr = n => `₹${Number(n).toLocaleString('en-IN')}`;

/** Minimal, safe markdown for chat replies: **bold**, "- " bullets, line breaks. */
export function miniMarkdown(text) {
  const lines = esc(text).split('\n');
  let html = '';
  let inList = false;
  for (const raw of lines) {
    const line = raw.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    if (/^\s*[-•]\s+/.test(line)) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${line.replace(/^\s*[-•]\s+/, '')}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      if (line.trim()) html += `<p>${line}</p>`;
    }
  }
  if (inList) html += '</ul>';
  return html;
}

/** Run an async UI action with a busy button; errors become toasts. */
export async function withBusy(btn, fn) {
  if (btn?.disabled) return undefined;
  const label = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
  try {
    return await fn();
  } finally {
    if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); btn.innerHTML = label; }
  }
}

/** Read the value of each named field inside a container: [data-field="name"]. */
export function readFields(root) {
  return Object.fromEntries(qsa('[data-field]', root).map(el => [
    el.dataset.field, el.type === 'checkbox' ? el.checked : el.value.trim(),
  ]));
}

/* ------------------------------------------------------------------ */
/* Form validation                                                     */
/* ------------------------------------------------------------------ */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UPI_RE = /^[\w.\-]{2,}@[a-zA-Z]{2,}$/;

export const isValidEmail = v => EMAIL_RE.test(String(v).trim());
export const isValidUpi = v => UPI_RE.test(String(v).trim());

/** Highlight a field as invalid until the user edits it. */
export function markInvalid(el) {
  if (!el) return;
  el.classList.add('is-invalid');
  const clear = () => el.classList.remove('is-invalid');
  el.addEventListener('input', clear, { once: true });
  el.addEventListener('change', clear, { once: true });
}

/** Remove every invalid highlight inside a container. */
export function clearInvalid(root) {
  qsa('.is-invalid', root).forEach(el => el.classList.remove('is-invalid'));
}

function isVisible(el) {
  return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
}

/**
 * Validate the visible fields inside `root`.
 * A field is required when its .form-group label contains a .req marker
 * (the red asterisk) or when the element has the `required` attribute.
 * Email inputs must be well-formed; `minlength` is honoured.
 *
 * @returns {{ok: boolean, field: Element|null, message: string}}
 */
export function validateFields(root) {
  if (!root) return { ok: true, field: null, message: '' };
  clearInvalid(root);
  const fields = qsa('input, select, textarea', root).filter(el =>
    el.type !== 'checkbox' && el.type !== 'hidden' && !el.readOnly && isVisible(el)
  );
  for (const el of fields) {
    const group = el.closest('.form-group');
    const label = group ? group.querySelector('.form-label') : null;
    const name = label ? label.textContent.replace('*', '').trim() : 'This field';
    const required = el.hasAttribute('required') || !!(label && label.querySelector('.req'));
    const value = String(el.value || '').trim();

    if (required && !value) {
      markInvalid(el);
      el.focus();
      return { ok: false, field: el, message: `${name} is required.` };
    }
    if (value && el.type === 'email' && !isValidEmail(value)) {
      markInvalid(el);
      el.focus();
      return { ok: false, field: el, message: 'Please enter a valid email address.' };
    }
    const min = Number(el.getAttribute('minlength'));
    if (value && min && value.length < min) {
      markInvalid(el);
      el.focus();
      return { ok: false, field: el, message: `${name} must be at least ${min} characters.` };
    }
  }
  return { ok: true, field: null, message: '' };
}

/** Reset every text-like field inside a container. */
export function resetFields(root) {
  if (!root) return;
  qsa('input, select, textarea', root).forEach(el => {
    if (el.readOnly) return;
    if (el.type === 'checkbox' || el.type === 'radio') el.checked = false;
    else if (el.tagName === 'SELECT') el.selectedIndex = 0;
    else el.value = '';
  });
  clearInvalid(root);
}

/** Copy text to the clipboard, with a fallback for non-secure (http) origins. */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through to the legacy path */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
