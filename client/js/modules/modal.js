/**
 * Generic modal (reuses the original swap-modal styling): openModal(title, html).
 * Closes on ✕, backdrop click and Escape; focus moves into the dialog and back.
 */
import { byId } from '../utils/helpers.js';

let lastFocus = null;

export function openModal(title, html) {
  const overlay = byId('app-modal');
  if (!overlay) return;
  byId('app-modal-title').textContent = title;
  byId('app-modal-body').innerHTML = html;
  lastFocus = document.activeElement;
  overlay.classList.add('open');
  setTimeout(() => (overlay.querySelector('input, select, textarea, button:not(.modal-close)') || overlay.querySelector('.modal-close'))?.focus(), 50);
}

export function closeModal() {
  byId('app-modal')?.classList.remove('open');
  lastFocus?.focus?.();
}

export function initModal() {
  const overlay = byId('app-modal');
  if (!overlay) return;
  overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay.classList.contains('open')) closeModal(); });
}
