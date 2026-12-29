/**
 * Private channel between one friend and the host, on top of any connection (WebRTC or relay).
 * Everybody in a room knows the room code, so the code alone cannot protect one friend from another.
 * The host has a key pair for each room and every friend makes a new one for each connection (ECDH P-256, AES-GCM).
 * Message numbers are the nonces and must grow, so nothing can be forged, read or replayed by others.
 */
const text = new TextEncoder();
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const EC = { name: 'ECDH', namedCurve: 'P-256' };
const newPair = (keep) => crypto.subtle.generateKey(EC, keep, ['deriveBits']);
const rawPublic = async (pair) => new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));

export const zip = async (data) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
/** Unpacks at most `max` bytes, so a tiny message cannot blow up into gigabytes. */
export async function unzip(data, max) {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(parts).arrayBuffer());
    size += value.length;
    if (size > max) { await reader.cancel(); throw new Error('Message too large'); }
    parts.push(value);
  }
}

/** The host's key pair for a room, in a form that can be saved. */
export async function newHostKey() {
  const pair = await newPair(true);
  return { pub: b64(await rawPublic(pair)), jwk: await crypto.subtle.exportKey('jwk', pair.privateKey) };
}
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Short name of a host key. It travels in the invite link, so a friend knows he reaches the real host. */
export async function fingerprint(pub) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', unb64(pub)));
  return [...h.slice(0, 12)].map((x) => LETTERS[x % 32]).join('');
}
/** Proof of who a player is, different for every room, so that one host cannot use it in another room. */
export async function roomKey(key, code) {
  return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(`${key}:${code}`))));
}

function channel(conn, { sendKey, readKey, maxIn, maxRate }) {
  let sent = 0;
  let seen = 0;
  let out = Promise.resolve();
  let inn = Promise.resolve();
  let alive = null; // set while waiting for a sign of life
  let second = { start: 0, count: 0 };
  const nonce = (n) => { const iv = new Uint8Array(12); new DataView(iv.buffer).setUint32(8, n); return iv; };
  const me = {
    send(m) {
      out = out.then(async () => {
        const q = ++sent;
        const e = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce(q) }, sendKey, await zip(text.encode(JSON.stringify(m))));
        conn.send({ q, e: b64(new Uint8Array(e)) });
      }).catch(() => {});
    },
    close() { clearTimeout(alive); conn.close(); },
    receive(f) {
      if (!Number.isInteger(f?.q) || typeof f.e !== 'string' || f.e.length > maxIn) return;
      const now = Date.now();
      if (now - second.start > 1000) second = { start: now, count: 0 };
      if (++second.count > maxRate) return;
      inn = inn.then(async () => {
        if (f.q <= seen) return;
        const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce(f.q) }, readKey, unb64(f.e));
        seen = f.q;
        const m = JSON.parse(new TextDecoder().decode(await unzip(data, maxIn * 8)));
        clearTimeout(alive);
        alive = null;
        if (m?.hb) { if (m.hb === 1) me.send({ hb: 2 }); return; }
        await me.onData?.(m);
      }).catch(() => {}); // not from the other side, or damaged
    },
  };
  // On the relay anybody in the room could say "he left", so ask before believing it
  conn.onBye = () => {
    if (alive) return;
    me.send({ hb: 1 });
    alive = setTimeout(() => { conn.close(); me.onClose?.(); }, 3000);
  };
  conn.onClose = () => { clearTimeout(alive); me.onClose?.(); };
  return me;
}
async function keys(privateKey, theirs, friendPub, hostPub) {
  const other = await crypto.subtle.importKey('raw', theirs, EC, false, []);
  const base = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'ECDH', public: other }, privateKey, 256), 'HKDF', false, ['deriveKey']);
  const make = (info) => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: text.encode(friendPub + hostPub), info: text.encode(info) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { toHost: await make('to host'), toFriend: await make('to friend') };
}

/** Host side: calls ready(channel) once the friend has sent his public key. */
export function acceptSecure(conn, hostKey, ready) {
  let ch = null;
  let started = false;
  conn.onData = async (m) => {
    if (ch) { ch.receive(m); return; }
    if (started || typeof m?.k !== 'string' || m.k.length > 200) return;
    started = true;
    try {
      const mine = await crypto.subtle.importKey('jwk', hostKey.jwk, EC, false, ['deriveBits']);
      const k = await keys(mine, unb64(m.k), m.k, hostKey.pub);
      ch = channel(conn, { sendKey: k.toFriend, readKey: k.toHost, maxIn: 64 * 1024, maxRate: 30 });
      ready(ch);
      conn.send({ k: hostKey.pub });
    } catch { conn.close(); }
  };
}
/** Friend side. expected: fingerprint of the host, when it is known. Resolves to { channel, print }. */
export function dialSecure(conn, expected) {
  return new Promise((done, fail) => {
    const timer = setTimeout(() => { conn.close(); fail(new Error('No answer')); }, 8000);
    let ch = null;
    let host = null;
    let bad = false;
    (async () => {
      const pair = await newPair(false);
      const pub = b64(await rawPublic(pair));
      conn.onData = async (m) => {
        if (typeof m?.k === 'string') {
          // Two different hosts answer: somebody pretends. Without the invite link nobody can say who is real
          if (host && host !== m.k && !expected) { bad = true; clearTimeout(timer); conn.close(); ch?.onClose?.(); fail(Object.assign(new Error('Somebody else answers for this room. Open the invite link from your host instead of typing the code.'), { final: true })); return; }
          if (host) return;
          const print = await fingerprint(m.k).catch(() => '');
          if (!print || (expected && print !== expected)) return; // not our host: keep waiting for the real one
          if (host) return;
          host = m.k;
          try {
            const k = await keys(pair.privateKey, unb64(m.k), pub, m.k);
            if (bad) return;
            ch = channel(conn, { sendKey: k.toHost, readKey: k.toFriend, maxIn: 4 * 1024 * 1024, maxRate: 200 });
            clearTimeout(timer);
            done({ channel: ch, print });
          } catch (e) { clearTimeout(timer); conn.close(); fail(e); }
          return;
        }
        ch?.receive(m);
      };
      conn.send({ k: pub });
    })().catch((e) => { clearTimeout(timer); fail(e); });
  });
}
