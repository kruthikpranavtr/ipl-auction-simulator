// Sign-up, sign-in and sign-out happen in the browser with Firebase Authentication.
// The server only verifies the resulting ID token and keeps the MongoDB profile (name, role, stats)
// linked to the Firebase uid. No passwords or password hashes are stored or accepted here.
import { z } from 'zod';
import { config } from '../config.js';
import { User } from '../models/index.js';
import { HttpError } from '../utils/http.js';

// Only a display name may be supplied; identity, email, role and guest status come from the token.
export const sessionSchema = z.object({ name: z.string().trim().min(2).max(40).optional() }).strip();

const PROVIDERS = new Set(['password', 'anonymous', 'google.com']);
const conflict = (message, code) => new HttpError(409, message, code);

function fallbackName(decoded, email) {
  const n = String(decoded.name || (email ? email.split('@')[0] : '') || '').trim().slice(0, 40);
  return n.length >= 2 ? n : 'Player';
}

/**
 * POST /auth/session — call after every Firebase sign-in. Returns the MongoDB profile for the
 * verified Firebase uid, creating or linking it on first use:
 *   1. a user already linked to this uid                    -> returned (name updated if given)
 *   2. a legacy user with the same email and no firebaseUid -> linked, ONLY if the token's email is
 *                                                              verified (prevents account takeover);
 *                                                              any old password hash is removed
 *   3. otherwise                                            -> a new user is created
 * Anonymous Firebase sign-ins become guest users. A user signing in with a verified ADMIN_EMAIL
 * address is promoted to admin.
 */
export async function session(req, res) {
  const decoded = req.firebase;
  const signInProvider = decoded.firebase?.sign_in_provider || 'other';
  const anonymous = signInProvider === 'anonymous';
  const email = !anonymous && typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : null;
  const verified = decoded.email_verified === true;
  const authProvider = PROVIDERS.has(signInProvider) ? signInProvider : 'other';
  const name = req.body?.name;

  let status = 200;
  let linked = false;
  let user = await User.findOne({ firebaseUid: decoded.uid });

  if (!user && email) {
    const existing = await User.findOne({ email });
    if (existing) {
      if (existing.firebaseUid) throw conflict('This email address is already linked to another sign-in', 'EMAIL_IN_USE');
      if (!verified) throw conflict('Verify your email address to link your existing account', 'EMAIL_NOT_VERIFIED');
      // Atomic: only links if nobody linked it in the meantime.
      user = await User.findOneAndUpdate(
        { _id: existing._id, firebaseUid: { $exists: false } },
        { $set: { firebaseUid: decoded.uid, authProvider, isGuest: false }, $unset: { passwordHash: 1 } },
        { new: true, strict: false }, // strict:false so $unset can remove the legacy field not in the schema
      );
      if (!user) throw conflict('This email address is already linked to another sign-in', 'EMAIL_IN_USE');
      linked = true;
    }
  }

  if (!user) {
    try {
      user = await User.create({
        firebaseUid: decoded.uid,
        authProvider,
        name: name || fallbackName(decoded, email),
        email: email || undefined,
        isGuest: anonymous,
      });
      status = 201;
    } catch (e) {
      if (e?.code !== 11000) throw e;
      // Two first sign-ins raced: the other request created it.
      user = await User.findOne({ firebaseUid: decoded.uid });
      if (!user) throw conflict('This email address is already in use', 'EMAIL_IN_USE');
    }
  } else {
    const set = {};
    if (name && name !== user.name) set.name = name;
    // A guest that upgraded to an email account in Firebase keeps the same uid and history.
    if (user.isGuest && !anonymous) set.isGuest = false;
    if (email && !user.email && verified && !(await User.exists({ email }))) set.email = email;
    if (user.authProvider !== authProvider) set.authProvider = authProvider;
    if (Object.keys(set).length) user = await User.findByIdAndUpdate(user._id, { $set: set }, { new: true });
  }

  if (config.adminEmail && email === config.adminEmail && verified && user.role !== 'admin') {
    user = await User.findByIdAndUpdate(user._id, { $set: { role: 'admin' } }, { new: true });
  }

  res.status(status).json({ user: user.toPublic(), created: status === 201, linked });
}

export async function me(req, res) {
  res.json({ user: req.user.toPublic() });
}
