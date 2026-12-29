// Firebase Authentication (web SDK). Only Auth is used: no Firestore, no Storage.
// The VITE_FIREBASE_* values are public identifiers (they ship in every Firebase web app), not secrets;
// access is protected by Firebase Auth and by the server verifying every ID token.
//
// Local development: with no VITE_FIREBASE_API_KEY set, the app uses the Auth emulator
// (npm run emulators:auth) with the demo-ipl-auction project, so no real Firebase project is needed.
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signOut } from 'firebase/auth';
import { BROWSER_MODE } from './mode.js';

const env = import.meta.env;
const useEmulator = env.VITE_USE_AUTH_EMULATOR === 'true' || (!env.VITE_FIREBASE_API_KEY && env.DEV);

// The public page (BROWSER_MODE) has no accounts, so Firebase is never started there.
const app = BROWSER_MODE ? null : initializeApp(
  useEmulator && !env.VITE_FIREBASE_API_KEY
    ? { apiKey: 'demo-api-key', authDomain: 'demo-ipl-auction.firebaseapp.com', projectId: 'demo-ipl-auction' }
    : {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    },
);

export const auth = app && getAuth(app);

if (auth && useEmulator) {
  connectAuthEmulator(auth, env.VITE_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099', { disableWarnings: true });
}

/** Resolves once Firebase has restored (or not) the previous session on page load. */
export const authReady = auth ? auth.authStateReady() : Promise.resolve();

/** Current user's ID token (refreshed by Firebase when close to expiry), or null when signed out. */
// Errors meaning the saved session can never be refreshed (account deleted or disabled, refresh
// token revoked). Network errors are not in this list: they are retried by the caller.
const DEAD_SESSION = new Set(['auth/invalid-refresh-token', 'auth/user-token-expired', 'auth/user-not-found', 'auth/user-disabled', 'auth/invalid-user-token']);

export async function currentIdToken(forceRefresh = false) {
  await authReady;
  const user = auth?.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(forceRefresh);
  } catch (e) {
    if (!DEAD_SESSION.has(e?.code)) throw e;
    // Sign out so public pages keep working and protected pages send the user to the login screen.
    await signOut(auth).catch(() => {});
    return null;
  }
}

/** Friendly messages for Firebase Auth error codes. */
const MESSAGES = {
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/email-already-in-use': 'An account with that email already exists. Try signing in.',
  'auth/weak-password': 'Password must be at least 8 characters.',
  'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
  'auth/network-request-failed': 'Cannot reach the sign-in service. Check your connection.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/operation-not-allowed': 'This sign-in method is not enabled.',
};
export function authMessage(e) {
  return MESSAGES[e?.code] || e?.message || 'Sign-in failed. Please try again.';
}
