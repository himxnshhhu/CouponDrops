/**
 * Socket.IO connection. The server identifies the user from the session
 * cookie (or, for a separately hosted frontend, the session token), so each
 * tab receives that user's notifications and balance updates; swap events are
 * broadcast to everyone for the live feed.
 */
import { state } from './state.js';
import { apiUrl, isRemoteApi, sessionToken } from './api.js';
import { addFeedItem } from './modules/swap.js';
import { receiveNotification } from './modules/notifications.js';
import { refreshUser } from './session.js';

let socket = null;
let ioLib = null;

// Loaded on demand: the server provides the client script, and a GitHub Pages
// copy ships its own in vendor/. If neither is there, the site works without live updates.
async function loadIo() {
  if (!ioLib) {
    const url = isRemoteApi ? new URL('../vendor/socket.io.esm.min.js', import.meta.url).href : '/socket.io/socket.io.esm.min.js';
    ioLib = (await import(url)).io;
  }
  return ioLib;
}

export async function connectRealtime() {
  socket?.disconnect();
  socket = null;
  let io;
  try { io = await loadIo(); } catch { return; }
  socket?.disconnect();
  socket = io(isRemoteApi ? apiUrl('') : undefined, {
    transports: ['websocket', 'polling'],
    withCredentials: true,
    auth: cb => cb({ token: sessionToken() }),
  });
  socket.on('swap', addFeedItem);
  socket.on('notification', receiveNotification);
  socket.on('balance', ({ points }) => {
    if (state.user && state.user.points !== points) refreshUser().catch(() => {});
  });
}
