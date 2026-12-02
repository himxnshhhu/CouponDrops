/**
 * Notifications bell: list from /api/notifications, live updates over
 * Socket.IO, and a toast for each new one.
 */
import { GET, POST } from '../api.js';
import { state } from '../state.js';
import { byId, esc, timeAgo } from '../utils/helpers.js';
import { showToast } from '../utils/toast.js';
import { ico, catIcon } from '../utils/icons.js';

let items = [];
let unread = 0;

const ICON = { reward: 'gift', warning: 'alert', info: 'bell' };

function render() {
  const badge = byId('notif-count');
  if (badge) {
    badge.textContent = unread > 9 ? '9+' : unread;
    badge.hidden = unread === 0;
  }
  const list = byId('notif-list');
  if (!list) return;
  list.innerHTML = items.length ? items.map(n => `
    <div class="notif-item${n.read ? '' : ' is-unread'}"${n.page ? ` onclick="showPage('${esc(n.page)}');closeNotifications()"` : ''}>
      <div class="notif-icon">${ico(ICON[n.type] || (n.type.startsWith('expiring') ? 'clock' : 'bell'))}</div>
      <div style="flex:1;min-width:0">
        <div class="notif-title">${esc(n.title)}</div>
        <div class="notif-body">${esc(n.body)}</div>
        <div class="notif-time">${timeAgo(n.createdAt)}</div>
      </div>
    </div>`).join('') : '<div class="notif-empty">You\'re all caught up ✨</div>';
}

export async function loadNotifications() {
  if (!state.user) { items = []; unread = 0; render(); return; }
  try {
    ({ items, unread } = await GET('/notifications'));
    render();
  } catch { /* non-critical */ }
}

export function toggleNotifications() {
  const panel = byId('notif-panel');
  panel?.classList.toggle('open');
  if (panel?.classList.contains('open')) loadNotifications();
}

export function closeNotifications() {
  byId('notif-panel')?.classList.remove('open');
}

export async function markNotificationsRead() {
  await POST('/notifications/read').catch(() => {});
  items = items.map(n => ({ ...n, read: true }));
  unread = 0;
  render();
}

/** A notification pushed by the server. */
export function receiveNotification(n) {
  items = [n, ...items].slice(0, 30);
  unread++;
  render();
  showToast(`${n.title}`, n.type === 'warning' ? '' : 'success');
}

export function initNotifications() {
  document.addEventListener('click', e => {
    const wrap = byId('notif-wrap');
    if (wrap && !wrap.contains(e.target)) closeNotifications();
  });
}
