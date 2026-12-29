/**
 * Friends mode without a server: the host's browser runs the auction and his friends connect to it.
 * First choice is a direct WebRTC connection (the free PeerJS broker only introduces the browsers to each other);
 * where a network blocks that, the messages go through relay.js.
 */
import { acceptSecure, dialSecure } from './secure.js';
import { RELAYS, relayDial, relayHost } from './relay.js';

const PREFIX = 'ipl-auction-sim-';
const BROKER = import.meta.env.VITE_PEER_HOST ? { host: import.meta.env.VITE_PEER_HOST, port: Number(import.meta.env.VITE_PEER_PORT || 443), path: '/', secure: import.meta.env.VITE_PEER_PORT === undefined } : {};
const newPeer = async (id) => { const { Peer } = await import('peerjs'); return id ? new Peer(PREFIX + id, BROKER) : new Peer(BROKER); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** PeerJS connection with the same shape as a relay connection: { send, close, open, onData, onClose } */
function wrap(c, peer) {
  const conn = { open: true, send: (m) => { if (c.open) c.send(m); }, close: () => { conn.open = false; if (peer) peer.destroy(); else c.close(); } };
  const gone = () => { if (!conn.open) return; conn.close(); conn.onClose?.(); };
  c.on('data', (m) => conn.onData?.(m));
  c.on('close', gone);
  c.on('error', gone);
  // A phone that goes to sleep does not always say goodbye
  c.on('iceStateChanged', (s) => {
    if (['failed', 'closed'].includes(s)) gone();
    else if (s === 'disconnected') setTimeout(() => { if (!['connected', 'completed'].includes(c.peerConnection?.iceConnectionState)) gone(); }, 5000);
  });
  return conn;
}
/** Resolves to the open peer, 'taken', or null when the broker cannot be reached. */
async function peerHost(code, onConn, retry) {
  for (let i = 0; i < (retry ? 20 : 2); i++) {
    const peer = await newPeer(code);
    const error = await new Promise((done) => { peer.once('open', () => done(null)); peer.once('error', done); setTimeout(() => done({ type: 'timeout' }), 8000); });
    if (!error) {
      let closed = false;
      peer.on('connection', (c) => c.once('open', () => onConn(wrap(c))));
      peer.on('error', () => {}); // one friend's failed connection must not end the room
      peer.on('disconnected', async () => { while (!closed && !peer.destroyed && peer.disconnected) { peer.reconnect(); await wait(4000); } });
      return { close() { closed = true; peer.destroy(); } };
    }
    peer.destroy();
    // After a reload the broker may keep the old address for a while
    if (error.type === 'unavailable-id' && !retry) return 'taken';
    await wait(3000);
  }
  return null;
}
async function peerDial(code) {
  if (new URLSearchParams(window.location.search).has('relay')) throw new Error('Relay only'); // ?relay tests the second way
  const peer = await newPeer();
  try {
    return await new Promise((done, fail) => {
      setTimeout(() => fail(new Error('No answer')), 14000);
      peer.on('error', fail);
      peer.once('open', () => { const c = peer.connect(PREFIX + code, { reliable: true }); c.once('open', () => done(wrap(c, peer))); });
    });
  } catch (e) { peer.destroy(); throw e; }
}

/** Opens a room; null when the code is taken. onRequest(user, name, payload) answers a friend; onGone(userId) when his last connection closes. */
export async function openRoom(code, { hostKey, hello, onRequest, onGone, retry }) {
  const friends = new Map(); // connection -> user id
  const onConn = (raw) => {
    const late = setTimeout(() => raw.close(), 10000);
    acceptSecure(raw, hostKey, (conn) => { clearTimeout(late); welcome(conn); });
  };
  const welcome = (conn) => {
    let second = { start: 0, count: 0 };
    const timer = setTimeout(() => { if (!friends.has(conn)) conn.close(); }, 20000);
    conn.onClose = () => {
      clearTimeout(timer);
      const id = friends.get(conn);
      if (friends.delete(conn) && ![...friends.values()].includes(id)) onGone(id);
    };
    conn.onData = async (m) => {
      if (!m || typeof m !== 'object') return;
      const now = Date.now();
      if (now - second.start > 1000) second = { start: now, count: 0 };
      if (++second.count > 15) return;
      if (m.hello) {
        if (friends.has(conn)) return; // one identity for each connection
        const r = hello(m.hello);
        if (r.ok) friends.set(conn, m.hello.id);
        conn.send({ re: m.n, data: r });
        return;
      }
      const id = friends.get(conn);
      if (!id || typeof m.name !== 'string') return;
      let data;
      try { data = await onRequest(id, m.name, m.payload || {}); } catch (e) { data = { ok: false, message: e.message }; }
      conn.send({ re: m.n, data: JSON.parse(JSON.stringify(data ?? { ok: true })) });
    };
  };
  const ways = [peerHost(code, onConn, retry), ...RELAYS.map((url) => relayHost(url, code, onConn).catch(() => null))];
  const first = await Promise.any(ways.map((w) => w.then((x) => x || Promise.reject(new Error('closed'))))).catch(() => null);
  const close = () => ways.forEach((w) => w.then((x) => x?.close?.()));
  if (!first) { close(); throw new Error('Cannot open the room. Check your internet connection.'); }
  if (first === 'taken') { close(); return null; }
  return {
    online: () => [...new Set(friends.values())],
    send(event, data) { const m = JSON.parse(JSON.stringify({ event, data })); for (const conn of friends.keys()) conn.send(m); },
    close,
  };
}

/** Joins a friend's room and keeps the connection alive. onEvent(name, data), onLink(connected). */
export function joinRoom(code, { host, onHost, me, onEvent, onLink }) {
  const waiting = new Map();
  let n = 0;
  let closed = false;
  let conn = null;
  let link = null;
  let expected = host; // fingerprint of the host's key
  const call = (c, m) => new Promise((done) => {
    const id = ++n;
    const timer = setTimeout(() => { waiting.delete(id); done({ ok: false, error: 'TIMEOUT', message: 'The host does not answer. The host must keep the page open.' }); }, 10000);
    waiting.set(id, (data) => { clearTimeout(timer); waiting.delete(id); done(data); });
    c.send({ n: id, ...m });
  });
  /** The direct way gets a head start; then the first way that works wins. */
  const reach = async () => {
    let c = null;
    const keep = (x) => { if (c) { x.close(); throw new Error('late'); } c = x; return x; };
    const safe = async (raw) => {
      if (c) { raw.close(); throw new Error('late'); }
      const { channel, print } = await dialSecure(raw, expected);
      keep(channel);
      expected = print;
      return channel;
    };
    const direct = peerDial(code).then(safe);
    const relays = Promise.race([wait(3500), direct.catch(() => {})]).then(() => { if (c) throw new Error('not needed'); return Promise.any(RELAYS.map((url) => relayDial(url, code).then(safe))); });
    return Promise.any([direct, relays]).catch((e) => { const known = e.errors?.flatMap((x) => x.errors || x).find((x) => x.final); throw known || new Error('Could not reach the host. Check the code, and ask the host to keep the page open.'); });
  };
  const dial = async () => {
    const c = await reach();
    c.onData = (m) => { if (m?.re) waiting.get(m.re)?.(m.data); else if (m?.event) onEvent(m.event, m.data); };
    c.onClose = () => {
      conn = null;
      link = null;
      if (closed) return;
      onLink(false);
      again();
    };
    const r = await call(c, { hello: await me() });
    if (!r.ok) { c.onClose = null; c.close(); throw Object.assign(new Error(r.message), { final: r.error !== 'TIMEOUT' }); }
    onHost(expected);
    if (closed) c.close();
    conn = c;
    return c;
  };
  const connect = () => { link ??= dial().catch((e) => { link = null; throw e; }); return link; };
  let looping = false;
  const again = async () => {
    if (looping) return;
    looping = true;
    while (!closed && !conn) {
      await wait(2500);
      try { await connect(); if (!closed) onLink(true); } catch { /* the host may be back soon */ }
    }
    looping = false;
  };
  return {
    async request(name, payload) {
      try { return await call(await connect(), { name, payload }); } catch (e) { return { ok: false, error: 'NO_HOST', message: e.message }; }
    },
    close() { closed = true; conn?.close(); },
  };
}
