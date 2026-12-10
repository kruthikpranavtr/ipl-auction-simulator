// Firebase Admin SDK, used ONLY to verify Firebase Authentication ID tokens.
// No Firestore, no Storage, no service-account key: verifying an ID token needs just the project id
// (Google's public signing keys are fetched and cached by the SDK). When FIREBASE_AUTH_EMULATOR_HOST
// is set (local development and tests) the SDK talks to the Auth emulator instead; config.js refuses
// to start in production with that variable set.
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { config } from './config.js';

const APP_NAME = 'ipl-auth';
let testVerifier = null;

export function firebaseAuth() {
  const app = getApps().find((a) => a.name === APP_NAME) || initializeApp({ projectId: config.firebaseProjectId }, APP_NAME);
  return getAuth(app);
}

/** Error with an HTTP status and a stable code, compatible with the app's error handler. */
function authError(code, message) {
  return Object.assign(new Error(message), { status: 401, code });
}

const ERROR_CODES = {
  'auth/id-token-expired': ['TOKEN_EXPIRED', 'Your session has expired, please sign in again'],
  'auth/id-token-revoked': ['TOKEN_REVOKED', 'Your session was revoked, please sign in again'],
  'auth/user-disabled': ['USER_DISABLED', 'This account has been disabled'],
  'auth/user-not-found': ['TOKEN_REVOKED', 'This account no longer exists'],
};

/**
 * Verify a Firebase ID token and return its decoded claims ({ uid, email, email_verified, firebase, exp, ... }).
 * checkRevoked also rejects revoked sessions and disabled/deleted users (one call to Firebase Auth).
 * Throws a 401 error with code INVALID_TOKEN, TOKEN_EXPIRED, TOKEN_REVOKED or USER_DISABLED.
 */
export async function verifyIdToken(token, { checkRevoked = false } = {}) {
  if (typeof token !== 'string' || !token || token.length > 4096) throw authError('INVALID_TOKEN', 'Sign in required');
  try {
    const decoded = testVerifier
      ? await testVerifier(token, { checkRevoked })
      : await firebaseAuth().verifyIdToken(token, checkRevoked);
    if (!decoded?.uid) throw Object.assign(new Error('no uid'), { code: 'auth/argument-error' });
    return decoded;
  } catch (e) {
    const [code, message] = ERROR_CODES[e?.code] || ['INVALID_TOKEN', 'Invalid sign-in token'];
    throw authError(code, message);
  }
}

/** Revocation checks need Firebase Auth; done on socket connect (long-lived) rather than every request. */
export const checkRevokedOnConnect = () => config.isProd || Boolean(config.authEmulatorHost) || Boolean(testVerifier);

/**
 * Tests only: replace token verification with a fake. Refuses to work outside NODE_ENV=test, so it can
 * never weaken verification in development or production.
 */
export function setTokenVerifierForTests(fn) {
  if (!config.isTest) throw new Error('setTokenVerifierForTests is only available when NODE_ENV=test');
  testVerifier = fn;
}
