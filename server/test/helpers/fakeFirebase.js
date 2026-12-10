// Fake Firebase token issuer for the server tests (NODE_ENV=test only). Tokens are opaque random
// strings mapped to decoded claims, so tests exercise the real middleware, routes and sockets while
// the actual signature checks are covered by test/firebase/auth.test.js against the Auth emulator.
import crypto from 'node:crypto';
import { setTokenVerifierForTests } from '../../src/firebase.js';

const tokens = new Map();
const revokedUids = new Set();

export function installFakeFirebase() {
  setTokenVerifierForTests(async (token, { checkRevoked }) => {
    const claims = tokens.get(token);
    if (!claims) throw Object.assign(new Error('bad token'), { code: 'auth/argument-error' });
    if (claims.exp * 1000 <= Date.now()) throw Object.assign(new Error('expired'), { code: 'auth/id-token-expired' });
    if (checkRevoked && revokedUids.has(claims.uid)) throw Object.assign(new Error('revoked'), { code: 'auth/id-token-revoked' });
    return { ...claims };
  });
}

/** Issue a token. provider: 'password' | 'anonymous'. ttlMs defaults to one hour. */
export function issueToken({ uid = `uid_${crypto.randomUUID()}`, email, emailVerified = false, provider = 'password', name, ttlMs = 3_600_000 } = {}) {
  const token = `fake.${crypto.randomBytes(24).toString('hex')}`;
  const claims = { uid, exp: (Date.now() + ttlMs) / 1000, firebase: { sign_in_provider: provider } };
  if (email) Object.assign(claims, { email, email_verified: emailVerified });
  if (name) claims.name = name;
  tokens.set(token, claims);
  return token;
}

export const revoke = (uid) => revokedUids.add(uid);
