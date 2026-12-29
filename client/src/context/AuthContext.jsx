import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail,
  signInAnonymously, signInWithEmailAndPassword, signOut, updateProfile,
} from 'firebase/auth';
import { api } from '../lib/api.js';
import { auth, authMessage } from '../lib/firebase.js';
import { BROWSER_MODE } from '../lib/mode.js';
import { resetSocket } from '../lib/socket.js';

const AuthCtx = createContext(null);

/** Firebase errors -> friendly Error; API errors pass through. */
const friendly = (e) => (e?.code?.startsWith?.('auth/') ? Object.assign(new Error(authMessage(e)), { code: e.code }) : e);

/**
 * Sign-up, sign-in and sign-out use Firebase Authentication in the browser. After every sign-in
 * the server is asked (POST /auth/session, with the Firebase ID token) for the app profile, which
 * it creates or links on first use. `user` is that profile ({ id, name, email, role, ... }).
 */
function FirebaseAuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState(null);
  const pendingName = useRef(null);

  const loadSession = useCallback(async () => {
    const name = pendingName.current || undefined;
    pendingName.current = null;
    const d = await api('/auth/session', { method: 'POST', body: name ? { name } : {} });
    setUser(d.user);
    setSessionError(null);
    return d.user;
  }, []);

  useEffect(() => onAuthStateChanged(auth, async (fbUser) => {
    resetSocket();
    setFirebaseUser(fbUser);
    if (!fbUser) {
      setUser(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      await loadSession();
    } catch (e) {
      // e.g. EMAIL_NOT_VERIFIED when an existing account can only be linked after verification.
      setUser(null);
      setSessionError(e);
    } finally {
      setLoading(false);
    }
  }), [loadSession]);

  /** Load the profile right after a sign-in (the auth listener may also do it; the server handles both). */
  const afterSignIn = useCallback(async () => {
    try {
      return await loadSession();
    } catch (e) {
      setSessionError(e);
      throw e;
    }
  }, [loadSession]);

  const value = useMemo(
    () => ({
      user,
      firebaseUser,
      loading,
      sessionError,
      login: async (email, password) => {
        try {
          return await afterSignIn(await signInWithEmailAndPassword(auth, email, password));
        } catch (e) {
          throw friendly(e);
        }
      },
      register: async (name, email, password) => {
        pendingName.current = name;
        try {
          const cred = await createUserWithEmailAndPassword(auth, email, password);
          await updateProfile(cred.user, { displayName: name });
          sendEmailVerification(cred.user).catch(() => {});
          pendingName.current = name;
          return await afterSignIn(cred);
        } catch (e) {
          throw friendly(e);
        }
      },
      guest: async (name) => {
        pendingName.current = name;
        try {
          return await afterSignIn(await signInAnonymously(auth));
        } catch (e) {
          throw friendly(e);
        }
      },
      resetPassword: async (email) => {
        try {
          await sendPasswordResetEmail(auth, email);
        } catch (e) {
          throw friendly(e);
        }
      },
      resendVerification: async () => {
        if (auth.currentUser) await sendEmailVerification(auth.currentUser).catch((e) => { throw friendly(e); });
      },
      /** After verifying the email in another tab: reload the Firebase user and retry linking. */
      retrySession: async () => {
        if (!auth.currentUser) return null;
        await auth.currentUser.reload();
        await auth.currentUser.getIdToken(true);
        return loadSession();
      },
      refresh: () => api('/auth/me').then((d) => setUser(d.user)),
      logout: async () => {
        resetSocket();
        setUser(null);
        await signOut(auth);
      },
    }),
    [user, firebaseUser, loading, sessionError, afterSignIn, loadSession],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

/** Public page without a server: only a name, kept in this browser (see lib/browserServer.js). */
const SIGNED_IN = 'ipl_token';
const signedIn = (value) => {
  try {
    if (value === undefined) return Boolean(localStorage.getItem(SIGNED_IN));
    if (value) localStorage.setItem(SIGNED_IN, 'this-browser');
    else localStorage.removeItem(SIGNED_IN);
  } catch { /* storage blocked: signed in until the page closes */ }
  return Boolean(value);
};
function BrowserAuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => signedIn());

  useEffect(() => {
    if (!signedIn()) return;
    api('/auth/me').then((d) => setUser(d.user)).catch(() => signedIn(false)).finally(() => setLoading(false));
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    guest: async (name) => {
      const d = await api('/auth/guest', { method: 'POST', body: { name } });
      signedIn(true);
      setUser(d.user);
      return d.user;
    },
    refresh: () => api('/auth/me').then((d) => setUser(d.user)),
    logout: async () => { signedIn(false); setUser(null); },
  }), [user, loading]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const AuthProvider = BROWSER_MODE ? BrowserAuthProvider : FirebaseAuthProvider;

export const useAuth = () => useContext(AuthCtx);
