// A1: real Firebase ID tokens from the Auth emulator, verified by the Admin SDK, through the real
// Express routes and Socket.IO server. Run with: npm run test:auth  (Auth emulator only).
// NOTE: the emulator issues UNSIGNED tokens and the Admin SDK skips signature checks in emulator
// mode; signature verification against Google's keys only happens with a real project, which is
// why config.js refuses FIREBASE_AUTH_EMULATOR_HOST in production.
process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'boss@test.local';

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import { io as ioc } from 'socket.io-client';
import { emulatorHost, PROJECT_ID } from './support.js';

const { url: authUrl } = emulatorHost('FIREBASE_AUTH_EMULATOR_HOST');
process.env.FIREBASE_PROJECT_ID = PROJECT_ID;
const { verifyIdToken, firebaseAuth } = await import('../../src/firebase.js');
const { connectDB, disconnectDB } = await import('../../src/db.js');
const { createApp } = await import('../../src/app.js');
const { createSocketServer } = await import('../../src/sockets/index.js');
const { auctionManager } = await import('../../src/services/auctionManager.js');
const { User } = await import('../../src/models/index.js');

let app, server, url;
const sockets = [];

before(async () => {
  const r = await fetch(`${authUrl}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' });
  assert.equal(r.status, 200);
  await connectDB({ ephemeral: true });
  app = createApp();
  server = http.createServer(app);
  createSocketServer(server);
  await new Promise((res) => server.listen(0, res));
  url = `http://localhost:${server.address().port}`;
});
after(async () => {
  sockets.forEach((s) => s.disconnect());
  await auctionManager.shutdown();
  server.close();
  await disconnectDB();
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Client-side sign-up / sign-in through the emulator's REST API (what the Firebase Web SDK does). */
async function identity(path, body) {
  const r = await fetch(`${authUrl}/identitytoolkit.googleapis.com/v1/${path}?key=fake-api-key`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, returnSecureToken: true }),
  });
  const json = await r.json();
  assert.equal(r.status, 200, JSON.stringify(json));
  return json;
}
const signUp = (email, password) => identity('accounts:signUp', email ? { email, password } : {});
const signIn = (email, password) => identity('accounts:signInWithPassword', { email, password });
const rejectsCode = (p, code) => assert.rejects(p, (e) => { assert.equal(e.code, code, e.message); return true; });
function connect(token) {
  const s = ioc(url, { auth: { token }, transports: ['websocket'], forceNew: true });
  sockets.push(s);
  return s;
}
const connected = (s) => new Promise((res, rej) => { s.once('connect', res); s.once('connect_error', (e) => rej(Object.assign(new Error(e.message), { code: e.data?.code }))); });

test('Admin SDK verifies emulator ID tokens: email, anonymous, garbage, wrong project', async () => {
  const { idToken, localId } = await signUp('ravi@test.local', 'emulator-pass-1');
  const d = await verifyIdToken(idToken);
  assert.deepEqual([d.uid, d.email, d.email_verified, d.firebase.sign_in_provider, d.aud], [localId, 'ravi@test.local', false, 'password', PROJECT_ID]);

  const anon = await signUp();
  assert.equal((await verifyIdToken(anon.idToken)).firebase.sign_in_provider, 'anonymous');

  await rejectsCode(verifyIdToken('garbage'), 'INVALID_TOKEN');
  await rejectsCode(verifyIdToken(''), 'INVALID_TOKEN');
  // Claims are still checked in emulator mode: a token for another project is rejected.
  const [h, p, s] = idToken.split('.');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  const foreign = [h, Buffer.from(JSON.stringify({ ...payload, aud: 'demo-other-project' })).toString('base64url'), s].join('.');
  await rejectsCode(verifyIdToken(foreign), 'INVALID_TOKEN');
});

test('revoked and disabled accounts are rejected when revocation is checked', async () => {
  const { idToken, localId } = await signUp('mira@test.local', 'emulator-pass-2');
  await wait(1100); // revocation compares whole seconds
  await firebaseAuth().revokeRefreshTokens(localId);
  // (In emulator mode the Admin SDK checks revocation on every call; in production only when asked.)
  await rejectsCode(verifyIdToken(idToken, { checkRevoked: true }), 'TOKEN_REVOKED');

  const other = await signUp('dina@test.local', 'emulator-pass-3');
  await firebaseAuth().updateUser(other.localId, { disabled: true });
  await rejectsCode(verifyIdToken(other.idToken, { checkRevoked: true }), 'USER_DISABLED');
});

test('end to end: real tokens create and link MongoDB profiles; protected routes and sockets accept them', async () => {
  const { idToken, localId } = await signUp('sam@test.local', 'emulator-pass-4');
  await request(app).get('/api/auctions').set('Authorization', `Bearer ${idToken}`).expect(401); // no profile yet
  const s = await request(app).post('/api/auth/session').set('Authorization', `Bearer ${idToken}`).send({ name: 'Sam' }).expect(201);
  assert.deepEqual([s.body.user.name, s.body.user.email, s.body.user.role], ['Sam', 'sam@test.local', 'user']);
  assert.equal((await User.findById(s.body.user.id).lean()).firebaseUid, localId);
  await request(app).get('/api/auctions').set('Authorization', `Bearer ${idToken}`).expect(200);
  // Signing in again (new token, same uid) returns the same MongoDB user.
  const again = await signIn('sam@test.local', 'emulator-pass-4');
  const s2 = await request(app).post('/api/auth/session').set('Authorization', `Bearer ${again.idToken}`).send({}).expect(200);
  assert.equal(s2.body.user.id, s.body.user.id);

  // Socket.IO with the real token (revocation checked on connect).
  await connected(connect(again.idToken));
  await assert.rejects(connected(connect('garbage')), (e) => e.code === 'INVALID_TOKEN');

  // Admin bootstrap needs a VERIFIED ADMIN_EMAIL; the emulator marks it verified via the Admin SDK.
  const boss = await signUp('boss@test.local', 'emulator-pass-5');
  const b1 = await request(app).post('/api/auth/session').set('Authorization', `Bearer ${boss.idToken}`).send({ name: 'Boss' }).expect(201);
  assert.equal(b1.body.user.role, 'user');
  await firebaseAuth().updateUser(boss.localId, { emailVerified: true });
  const verified = await signIn('boss@test.local', 'emulator-pass-5');
  const b2 = await request(app).post('/api/auth/session').set('Authorization', `Bearer ${verified.idToken}`).send({}).expect(200);
  assert.equal(b2.body.user.role, 'admin');
  await request(app).get('/api/admin/overview').set('Authorization', `Bearer ${verified.idToken}`).expect(200);
  await request(app).get('/api/admin/overview').set('Authorization', `Bearer ${again.idToken}`).expect(403);
});
