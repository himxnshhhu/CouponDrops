/** In-app notifications (stored, then pushed live to the user's open tabs). */
import { all, get, run } from '../db/database.js';
import { emitToUser } from './realtime.js';

export function notify(userId, { type, title, body, page = null }) {
  const user = get('SELECT notify_enabled FROM users WHERE id = ?', userId);
  if (!user) return;
  const { lastInsertRowid } = run(
    'INSERT INTO notifications (user_id, type, title, body, page) VALUES (?, ?, ?, ?, ?)',
    userId, type, title, body, page,
  );
  const n = get('SELECT * FROM notifications WHERE id = ?', lastInsertRowid);
  if (user.notify_enabled) emitToUser(userId, 'notification', toView(n));
}

export const toView = n => ({
  id: n.id, type: n.type, title: n.title, body: n.body, page: n.page,
  read: !!n.is_read, createdAt: n.created_at,
});

export function listNotifications(userId) {
  const items = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30', userId).map(toView);
  const unread = get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0', userId).n;
  return { items, unread };
}

export function markAllRead(userId) {
  run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', userId);
}
