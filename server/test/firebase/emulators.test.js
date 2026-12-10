// F1: environment check — the Auth, Firestore and Storage emulators are running for a demo
// project, reachable, and isolated from any real Firebase project. (No app code is exercised yet.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emulatorHost, PROJECT_ID } from './support.js';

test('auth emulator: email/password sign-up, sign-in and anonymous (guest) sign-in issue ID tokens', async () => {
  const { url } = emulatorHost('FIREBASE_AUTH_EMULATOR_HOST');
  const api = (p, body) =>
    fetch(`${url}/identitytoolkit.googleapis.com/v1/${p}?key=fake-api-key`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));

  const email = `f1-${Date.now()}@test.local`;
  const signUp = await api('accounts:signUp', { email, password: 'password123', returnSecureToken: true });
  assert.equal(signUp.status, 200, JSON.stringify(signUp.body));
  assert.ok(signUp.body.idToken && signUp.body.localId);

  const bad = await api('accounts:signInWithPassword', { email, password: 'wrong-password', returnSecureToken: true });
  assert.equal(bad.status, 400);

  const ok = await api('accounts:signInWithPassword', { email, password: 'password123', returnSecureToken: true });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.localId, signUp.body.localId);

  const guest = await api('accounts:signUp', { returnSecureToken: true });
  assert.equal(guest.status, 200);
  assert.ok(guest.body.idToken);
  assert.notEqual(guest.body.localId, signUp.body.localId);
});

test('firestore emulator: reachable for the demo project', async () => {
  const { url } = emulatorHost('FIRESTORE_EMULATOR_HOST');
  const r = await fetch(`${url}/v1/projects/${PROJECT_ID}/databases/(default)/documents/players?pageSize=1`, { headers: { Authorization: 'Bearer owner' } });
  assert.equal(r.status, 200);
});

test('storage emulator: reachable', async () => {
  const { url } = emulatorHost('FIREBASE_STORAGE_EMULATOR_HOST');
  const r = await fetch(`${url}/v0/b/${PROJECT_ID}.appspot.com/o`);
  assert.ok(r.status < 500, `storage emulator answered ${r.status}`);
});
