import { io } from 'socket.io-client';
import { SOCKET_URL, getToken } from './api.js';

let socket = null;
let socketToken = null;

/** Single shared, authenticated socket. Re-created when the auth token changes. */
export function getSocket() {
  const token = getToken();
  if (socket && socketToken === token) return socket;
  if (socket) socket.disconnect();
  socketToken = token;
  socket = io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
  });
  return socket;
}

export function emitAck(event, payload, timeout = 8000) {
  const s = getSocket();
  return new Promise((resolve) => {
    s.timeout(timeout).emit(event, payload, (err, res) => {
      if (err) resolve({ ok: false, error: 'TIMEOUT', message: 'Server did not respond — check your connection' });
      else resolve(res);
    });
  });
}

export function resetSocket() {
  if (socket) socket.disconnect();
  socket = null;
  socketToken = null;
}
