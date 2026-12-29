/**
 * Second way into a friend's room, for networks that block WebRTC (many colleges and phone networks).
 * Messages pass through free public MQTT brokers over secure WebSockets. The brokers are open to everybody,
 * so each message is packed and encrypted with a key made from the room code. That keeps strangers out;
 * secure.js protects the friends in a room from each other.
 */
import { unzip, zip } from './secure.js';

export const RELAYS = import.meta.env.VITE_RELAYS ? import.meta.env.VITE_RELAYS.split(',') : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

const bytes = new TextEncoder();
async function secrets(code, max) {
  const base = await crypto.subtle.importKey('raw', bytes.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes.encode('ipl-auction-simulator'), iterations: 100000 }, base, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return {
    topic: `ipl-auction-sim/${[...bits.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')}`,
    async pack(m) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await zip(bytes.encode(JSON.stringify(m)))));
      const all = new Uint8Array(12 + body.length);
      all.set(iv);
      all.set(body, 12);
      return all;
    },
    async unpack(data) {
      const d = new Uint8Array(data);
      if (d.length > max) throw new Error('Message too large');
      return JSON.parse(new TextDecoder().decode(await unzip(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, key, d.slice(12)), max * 2)));
    },
  };
}
/** Packing takes a moment, so this keeps messages in order. */
const queue = () => { let last = Promise.resolve(); return (job) => { last = last.then(job).catch(() => {}); return last; }; };

async function open(url, code, will, topics, max) {
  const [{ default: mqtt }, box] = await Promise.all([import('mqtt'), secrets(code, max)]);
  const client = mqtt.connect(url, { keepalive: 20, connectTimeout: 8000, reconnectPeriod: 3000, queueQoSZero: false, will: { topic: box.topic + will.to, payload: await box.pack(will.message), qos: 0, retain: false }, protocolVersion: 4 });
  client.on('error', () => {});
  const out = queue();
  const inn = queue();
  return {
    client, box,
    post: (to, m) => out(async () => { const data = await box.pack(m); if (client.connected) client.publish(box.topic + to, data); }),
    listen: (fn) => client.on('message', (topic, data) => inn(async () => fn(topic.slice(box.topic.length), await box.unpack(data)))),
    ready: (fn) => client.on('connect', () => client.subscribe(topics.map((t) => box.topic + t), (e) => { if (!e) fn(); })),
  };
}

/** Host side. onConn(conn) for every friend; conn: { send, close, open, onData, onClose } */
export async function relayHost(url, code, onConn) {
  const line = await open(url, code, { to: '/all', message: { bye: 1 } }, ['/host'], 128 * 1024);
  const conns = new Map();
  line.listen((_, { c, m, bye }) => {
    let conn = conns.get(c);
    if (bye) { conn?.onBye?.(); return; }
    if (typeof c !== 'string' || !/^\w{8,40}$/.test(c)) return;
    if (!conn) {
      if (conns.size >= 60) return;
      conn = { open: true, send: (x) => line.post(`/to/${c}`, { m: x }), close() { conns.delete(c); conn.open = false; line.post(`/to/${c}`, { bye: 1 }); } };
      conns.set(c, conn);
      onConn(conn);
    }
    if (m?.ping) conn.send({ pong: 1 });
    else conn.onData?.(m);
  });
  return new Promise((done) => {
    // Friends who still think they are connected to an earlier page of this host must say hello again
    line.ready(() => { line.post('/all', { bye: 1 }); done({ close: () => line.post('/all', { bye: 1 }).then(() => line.client.end()) }); });
    setTimeout(() => done(null), 9000); // keeps trying in the background
  });
}

/** Friend side: resolves when the host answers. */
export async function relayDial(url, code) {
  const c = crypto.randomUUID().replace(/-/g, '');
  const line = await open(url, code, { to: '/host', message: { c, bye: 1 } }, [`/to/${c}`, '/all'], 4 * 1024 * 1024);
  return new Promise((done, fail) => {
    const conn = { open: false, send: (m) => line.post('/host', { c, m }), close() { conn.open = false; line.post('/host', { c, bye: 1 }).then(() => line.client.end()); } };
    const lost = () => { if (!conn.open) return; conn.open = false; line.client.end(true); conn.onClose?.(); };
    const timer = setTimeout(() => { line.client.end(true); fail(new Error('No answer')); }, 14000);
    line.listen((_, m) => {
      if (m.bye) { if (conn.open) conn.onBye?.(); }
      else if (m.m?.pong) { if (!conn.open) { clearTimeout(timer); conn.open = true; done(conn); } }
      else conn.onData?.(m.m);
    });
    line.ready(() => conn.send({ ping: 1 }));
    line.client.on('close', lost);
  });
}
