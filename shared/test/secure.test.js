import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptSecure, dialSecure, fingerprint, newHostKey, roomKey, unzip, zip } from '../../client/src/lib/secure.js';
import { safePath } from '../../client/src/lib/safePath.js';

const tick = (ms = 60) => new Promise((r) => { setTimeout(r, ms); });
/** Two ends of a line that a dishonest player can listen to and write on. */
function line() {
  const seen = [];
  const a = { close() { a.closed = true; } };
  const b = { close() { b.closed = true; } };
  a.send = (m) => { seen.push(m); setTimeout(() => b.onData?.(m)); };
  b.send = (m) => { seen.push(m); setTimeout(() => a.onData?.(m)); };
  return { friend: a, host: b, seen };
}
async function pair(expected) {
  const l = line();
  const key = await newHostKey();
  const got = [];
  let hostSide;
  acceptSecure(l.host, key, (c) => { hostSide = c; c.onData = (m) => got.push(m); });
  const { channel, print } = await dialSecure(l.friend, expected ?? await fingerprint(key.pub));
  return { ...l, key, got, hostSide, channel, print };
}

test('a friend and the host talk; nobody else can read it', async () => {
  const p = await pair();
  p.channel.send({ hello: { key: 'SECRET-KEY' } });
  await tick();
  assert.deepEqual(p.got, [{ hello: { key: 'SECRET-KEY' } }]);
  assert.ok(!JSON.stringify(p.seen).includes('SECRET'));
});
test('replayed, forged and damaged messages are ignored', async () => {
  const p = await pair();
  p.channel.send({ bid: 1 });
  await tick();
  const old = p.seen.at(-1);
  p.host.onData(old); // the same bid once more
  p.host.onData({ ...old, q: 9 }); // with a new number
  p.host.onData({ q: 10, e: 'AAAA' });
  p.host.onData({ m: { bid: 5 } });
  p.host.onData(null);
  await tick();
  p.channel.send({ bid: 2 });
  await tick();
  assert.deepEqual(p.got, [{ bid: 1 }, { bid: 2 }]);
});
test('a false "he left" does not end the connection; a real one does', async () => {
  const p = await pair();
  let closed = false;
  p.hostSide.onClose = () => { closed = true; };
  p.host.onBye();
  await tick(4300);
  assert.equal(closed, false);
  p.friend.onData = null;
  p.host.onBye();
  await tick(4300);
  assert.equal(closed, true);
});
test('a false host is not accepted', async () => {
  const l = line();
  const real = await fingerprint((await newHostKey()).pub);
  acceptSecure(l.host, await newHostKey(), () => {});
  await assert.rejects(dialSecure(l.friend, real), /No answer/);
});
test('two hosts for a typed code: the friend is warned', async () => {
  const l = line();
  let lost = false;
  acceptSecure(l.host, await newHostKey(), () => {});
  const { channel } = await dialSecure(l.friend);
  channel.onClose = () => { lost = true; };
  l.friend.onData({ k: (await newHostKey()).pub });
  await tick();
  assert.ok(lost && l.friend.closed);
});
test('a message cannot unpack into gigabytes', async () => {
  const bomb = await zip(new Uint8Array(50_000_000));
  assert.ok(bomb.length < 100_000);
  await assert.rejects(unzip(bomb, 512 * 1024), /too large/);
});
test('the proof of identity differs for every room', async () => {
  assert.notEqual(await roomKey('k', 'AAAAAA'), await roomKey('k', 'BBBBBB'));
});
test('after signing in, only addresses inside the site are opened', () => {
  for (const good of ['/', '/join', '/room/ABC234?h=XYZ']) assert.equal(safePath(good), good);
  for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)', '/a//evil', '/\t/evil.example', '', null]) assert.equal(safePath(bad), '/', String(bad));
});
