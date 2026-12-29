import { browserApi } from './browserServer.js';
// No token is stored by the app: the Firebase SDK keeps the session and hands out fresh ID tokens.
import { currentIdToken } from './firebase.js';
import { BROWSER_MODE } from './mode.js';

export { BROWSER_MODE };
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
export class ApiError extends Error {
  constructor(status, message, code, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function api(path, { method = 'GET', body, query } = {}) {
  if (BROWSER_MODE) {
    return browserApi(path, { method, body, query }).catch((e) => { throw new ApiError(e.status || 500, e.message, e.code); });
  }
  const url = new URL(`${BASE}/api${path}`, window.location.origin);
  if (query) Object.entries(query).forEach(([k, v]) => v !== undefined && v !== '' && v !== null && url.searchParams.set(k, v));
  const send = async (forceRefresh) => {
    const headers = { Accept: 'application/json' };
    const token = await currentIdToken(forceRefresh);
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    try {
      return await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch {
      throw new ApiError(0, 'Cannot reach the server. Check your connection.', 'NETWORK');
    }
  };
  let res = await send(false);
  let data = res.status === 204 ? null : await res.json().catch(() => ({}));
  // An expired/stale token: get a fresh one from Firebase and retry once.
  if (res.status === 401 && ['TOKEN_EXPIRED', 'INVALID_TOKEN'].includes(data?.error?.code)) {
    res = await send(true);
    data = res.status === 204 ? null : await res.json().catch(() => ({}));
  }
  if (res.status === 204) return null;
  if (!res.ok) throw new ApiError(res.status, data?.error?.message || `Request failed (${res.status})`, data?.error?.code, data?.error?.details);
  return data;
}

export const SOCKET_URL = BASE || undefined;
