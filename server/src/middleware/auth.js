// Authentication: every protected route and socket proves identity with a Firebase ID token.
// The user's identity is ONLY the uid inside the verified token; ids, emails or roles sent by the
// browser are never trusted. The MongoDB user (and its role) is looked up by that uid, so all
// existing authorization checks (host, team owner, admin) keep comparing MongoDB _ids as before.
import { User } from '../models/index.js';
import { verifyIdToken } from '../firebase.js';
import { HttpError, forbidden, unauthorized } from '../utils/http.js';

function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
}

/**
 * Verify a token and load the linked MongoDB user.
 * Returns { decoded, user } where user is null if this Firebase account has no profile yet.
 */
export async function authenticate(token, { checkRevoked = false } = {}) {
  const decoded = await verifyIdToken(token, { checkRevoked });
  const user = await User.findOne({ firebaseUid: decoded.uid });
  return { decoded, user };
}

/** Verified Firebase token required; the MongoDB profile may not exist yet (used by /auth/session). */
export async function requireToken(req, _res, next) {
  try {
    req.firebase = await verifyIdToken(bearer(req));
    next();
  } catch (e) {
    next(e);
  }
}

/** Verified Firebase token AND a linked MongoDB user required. Sets req.user (Mongoose document). */
export async function requireAuth(req, _res, next) {
  try {
    const { decoded, user } = await authenticate(bearer(req));
    if (!user) return next(new HttpError(401, 'Finish signing in to create your profile', 'PROFILE_NOT_LINKED'));
    req.firebase = decoded;
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
}

/** Like requireAuth, but anonymous requests (or invalid tokens) simply get req.user = null. */
export async function optionalAuth(req, _res, next) {
  req.user = null;
  const token = bearer(req);
  if (token) {
    try {
      req.user = (await authenticate(token)).user;
    } catch {
      req.user = null;
    }
  }
  next();
}

/** Role comes from MongoDB (set by an admin or the ADMIN_EMAIL bootstrap), never from the token or client. */
export function requireAdmin(req, _res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== 'admin') return next(forbidden('Admin access required'));
  next();
}
