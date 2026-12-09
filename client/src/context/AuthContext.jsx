import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from '../lib/api.js';
import { resetSocket } from '../lib/socket.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));

  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  const handle = useCallback((d) => {
    setToken(d.token);
    resetSocket();
    setUser(d.user);
    return d.user;
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      login: (email, password) => api('/auth/login', { method: 'POST', body: { email, password } }).then(handle),
      register: (name, email, password) => api('/auth/register', { method: 'POST', body: { name, email, password } }).then(handle),
      guest: (name) => api('/auth/guest', { method: 'POST', body: { name } }).then(handle),
      refresh: () => api('/auth/me').then((d) => setUser(d.user)),
      logout: () => {
        setToken(null);
        resetSocket();
        setUser(null);
      },
    }),
    [user, loading, handle],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
