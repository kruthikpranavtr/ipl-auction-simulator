/**
 * Friends mode without a server: the host's browser runs the auction, friends connect to it with WebRTC.
 * The free PeerJS broker (peerjs.com) only introduces the browsers to each other.
 */
const PREFIX = 'ipl-auction-sim-';
const BROKER = import.meta.env.VITE_PEER_HOST ? { host: import.meta.env.VITE_PEER_HOST, port: Number(import.meta.env.VITE_PEER_PORT || 443), path: '/', secure: import.meta.env.VITE_PEER_PORT === undefined } : {};
const newPeer = async (id) => { const { Peer } = await import('peerjs'); return id ? new Peer(PREFIX + id, BROKER) : new Peer(BROKER); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Opens a room. onRequest(user, name, payload) answers a friend; onGone(userId) when his last connection closes. */
export async function openRoom(code, { hello, onRequest, onGone, retry }) {
  const friends = new Map(); // connection -> user id
  let closed = false;
  let peer;
  const listen = () => peer.on('connection', (conn) => {
    let second = { start: 0, count: 0 };
    const timer = setTimeout(() => { if (!friends.has(conn)) conn.close(); }, 10000);
    const gone = () => {
      clearTimeout(timer);
      const id = friends.get(conn);
      if (friends.delete(conn) && ![...friends.values()].includes(id)) onGone(id);
    };
    conn.on('data', async (m) => {
      if (!m || typeof m !== 'object') return;
      const now = Date.now();
      if (now - second.start > 1000) second = { start: now, count: 0 };
      if (++second.count > 15) return;
      if (m.hello) {
        const r = hello(m.hello);
        if (r.ok) friends.set(conn, m.hello.id);
        conn.send({ re: m.n, data: r });
        return;
      }
      const id = friends.get(conn);
      if (!id || typeof m.name !== 'string') return;
      let data;
      try { data = await onRequest(id, m.name, m.payload || {}); } catch (e) { data = { ok: false, message: e.message }; }
      if (conn.open) conn.send({ re: m.n, data: JSON.parse(JSON.stringify(data ?? { ok: true })) });
    });
    conn.on('close', gone);
    conn.on('error', gone);
    // A phone that goes to sleep does not always say goodbye
    conn.on('iceStateChanged', (s) => { if (['failed', 'closed'].includes(s)) { conn.close(); gone(); } });
  });
  for (let i = 0; ; i++) {
    peer = await newPeer(code);
    const error = await new Promise((done) => { peer.once('open', () => done(null)); peer.once('error', done); });
    if (!error) break;
    peer.destroy();
    // After a reload the broker may keep the old address for a while
    if (error.type === 'unavailable-id' && !retry) return null;
    if (i >= (retry ? 20 : 1)) throw new Error('Cannot open the room. Check your internet connection.');
    await wait(3000);
  }
  listen();
  peer.on('error', () => {}); // one friend's failed connection must not end the room
  peer.on('disconnected', async () => { while (!closed && !peer.destroyed && peer.disconnected) { peer.reconnect(); await wait(4000); } });
  return {
    online: () => [...new Set(friends.values())],
    send(event, data) { const m = JSON.parse(JSON.stringify({ event, data })); for (const conn of friends.keys()) if (conn.open) conn.send(m); },
    close() { closed = true; peer.destroy(); },
  };
}

/** Joins a friend's room and keeps the connection alive. onEvent(name, data), onLink(connected). */
export function joinRoom(code, { me, onEvent, onLink }) {
  const waiting = new Map();
  let n = 0;
  let closed = false;
  let conn = null;
  let link = null;
  const call = (c, m, ms = 10000) => new Promise((done) => {
    const id = ++n;
    const timer = setTimeout(() => { waiting.delete(id); done({ ok: false, error: 'TIMEOUT', message: 'The host does not answer. The host must keep the page open.' }); }, ms);
    waiting.set(id, (data) => { clearTimeout(timer); waiting.delete(id); done(data); });
    c.send({ n: id, ...m });
  });
  const dial = async () => {
    const peer = await newPeer();
    const c = await new Promise((done, fail) => {
      const timer = setTimeout(() => fail(new Error('Could not reach the host. Check the code, and ask the host to keep the page open.')), 15000);
      peer.on('error', (e) => { clearTimeout(timer); fail(new Error(e.type === 'peer-unavailable' ? 'No open room with this code. The host must keep the page open.' : 'Could not connect. Check your internet connection.')); });
      peer.once('open', () => { const x = peer.connect(PREFIX + code, { reliable: true }); x.once('open', () => { clearTimeout(timer); done(x); }); });
    }).catch((e) => { peer.destroy(); throw e; });
    c.on('data', (m) => { if (m?.re) waiting.get(m.re)?.(m.data); else if (m?.event) onEvent(m.event, m.data); });
    const r = await call(c, { hello: me() });
    if (!r.ok) { peer.destroy(); throw new Error(r.message); }
    let lost = false;
    const drop = () => {
      if (lost) return;
      lost = true;
      conn = null;
      link = null;
      peer.destroy();
      if (closed) return;
      onLink(false);
      again();
    };
    c.on('close', drop);
    c.on('error', drop);
    c.on('iceStateChanged', (s) => { if (['failed', 'closed', 'disconnected'].includes(s)) setTimeout(() => { if (!c.open || c.peerConnection?.iceConnectionState !== 'connected') drop(); }, 4000); });
    conn = c;
    conn.bye = () => peer.destroy();
    return c;
  };
  const connect = () => { link ??= dial().catch((e) => { link = null; throw e; }); return link; };
  const again = async () => {
    while (!closed && !conn) {
      await wait(2500);
      try { await connect(); if (!closed) onLink(true); } catch { /* the host may be back soon */ }
    }
  };
  return {
    async request(name, payload) {
      try { return await call(await connect(), { name, payload }); } catch (e) { return { ok: false, error: 'NO_HOST', message: e.message }; }
    },
    close() { closed = true; conn?.bye(); },
  };
}
