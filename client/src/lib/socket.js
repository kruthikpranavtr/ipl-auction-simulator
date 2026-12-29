import { io } from 'socket.io-client';
import { onIdTokenChanged } from 'firebase/auth';
import { SOCKET_URL } from './api.js';
import { ask, browserSocket } from './browserServer.js';
import { auth, currentIdToken } from './firebase.js';
import { BROWSER_MODE } from './mode.js';

let socket = null;
let socketUid = null;

/**
 * Single shared socket authenticated with the signed-in user's Firebase ID token.
 * A fresh token is fetched for every (re)connection, and refreshed tokens are pushed to the server
 * with 'auth:refresh' so long auctions are not cut off when a token expires (~1 hour).
 */
export function getSocket() {
  if (BROWSER_MODE) return browserSocket;
  const uid = auth.currentUser?.uid || null;
  if (socket && socketUid === uid) return socket;
  if (socket) socket.disconnect();
  socketUid = uid;
  socket = io(SOCKET_URL, {
    // Called before each connection attempt, so reconnects always use a current token.
    auth: (cb) => {
      currentIdToken().then((token) => cb({ token }), () => cb({ token: null }));
    },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
  });
  const s = socket;
  // The server closes the socket when the token it holds expires; reconnect with a fresh one.
  s.on('auth:expired', () => {
    currentIdToken(true).finally(() => {
      if (socket === s) s.connect();
    });
  });
  return socket;
}

// Firebase refreshes ID tokens shortly before they expire; hand the new one to the server.
if (!BROWSER_MODE) onIdTokenChanged(auth, async (user) => {
  if (!socket) return;
  if (!user || user.uid !== socketUid) {
    resetSocket();
    return;
  }
  if (socket.connected) socket.emit('auth:refresh', { token: await user.getIdToken() }, () => {});
});

export function emitAck(event, payload, timeout = 8000) {
  if (BROWSER_MODE) return ask(event, payload);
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
  socketUid = null;
}
