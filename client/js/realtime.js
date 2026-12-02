/**
 * Socket.IO connection. The server identifies the user from the session
 * cookie, so each tab receives that user's notifications and balance updates;
 * swap events are broadcast to everyone for the live feed.
 */
import { io } from '/socket.io/socket.io.esm.min.js';
import { state } from './state.js';
import { addFeedItem } from './modules/swap.js';
import { receiveNotification } from './modules/notifications.js';
import { refreshUser } from './session.js';

let socket = null;

export function connectRealtime() {
  socket?.disconnect();
  socket = io({ transports: ['websocket', 'polling'] });
  socket.on('swap', addFeedItem);
  socket.on('notification', receiveNotification);
  socket.on('balance', ({ points }) => {
    if (state.user && state.user.points !== points) refreshUser().catch(() => {});
  });
}
