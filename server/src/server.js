/**
 * Entry point: seeds an empty database, starts HTTP + Socket.IO, schedules jobs.
 *   npm start  →  http://localhost:3000
 */
import http from 'node:http';
import { Server } from 'socket.io';
import { config } from './config.js';
import { createApp } from './app.js';
import { isSeeded, seed } from './db/seed.js';
import { scheduleExpiryJob } from './jobs/expiry.js';
import { COOKIE, userFromToken } from './middleware/auth.js';
import { attachIo } from './services/realtime.js';

if (!isSeeded()) {
  seed();
  console.log('[db] New database created and seeded with demo data (logins: see README).');
}

const app = createApp();
const server = http.createServer(app);

const io = new Server(server, {
  serveClient: true,
  cors: config.clientOrigins.length ? { origin: config.clientOrigins, credentials: true } : undefined,
});
io.use((socket, next) => {
  const cookies = Object.fromEntries((socket.handshake.headers.cookie || '').split(';')
    .map(c => c.trim().split('=').map(decodeURIComponent)).filter(p => p[0]));
  socket.data.user = userFromToken(cookies[COOKIE] || socket.handshake.auth?.token);
  next();
});
io.on('connection', socket => {
  if (socket.data.user) socket.join(`user:${socket.data.user.id}`);
});
attachIo(io);

scheduleExpiryJob();

server.listen(config.port, () => {
  console.log(`\n  Coupon Drops running at http://localhost:${config.port}`);
  console.log(`  DropBot mode: ${config.chatEnabled ? `Claude (${config.anthropicModel})` : 'offline (set ANTHROPIC_API_KEY in server/.env for AI mode)'}`);
  console.log(`  API docs:     http://localhost:${config.port}/docs\n`);
});
