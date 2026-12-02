/**
 * Realtime events over Socket.IO.
 * Services call emitToUser()/broadcast(); server.js attaches the io instance.
 * When no io is attached (tests, seeding) the calls are no-ops.
 */
let io = null;

export function attachIo(instance) {
  io = instance;
}

export function emitToUser(userId, event, payload) {
  if (io) io.to(`user:${userId}`).emit(event, payload);
}

export function broadcast(event, payload) {
  if (io) io.emit(event, payload);
}
