// Link existing (pre-Firebase) MongoDB users to Firebase Authentication accounts.
//
//   npm run link-firebase-users -w server              dry run: reads only, prints the plan
//   npm run link-firebase-users -w server -- --apply   creates/links accounts (Auth emulator only)
//   add --assign-guest-emails to give old guest users (no email) a placeholder <name>@local.test
//   address so they can be linked too (local test data only)
//
// For every user that has an email and no firebaseUid:
//   - a Firebase account is created in the Auth EMULATOR with the same email (marked verified,
//     because it is the same person moving to the new sign-in) and a new random password;
//   - the MongoDB user gets firebaseUid + authProvider, and its old password hash is removed.
// The MongoDB _id does not change, so hosted auctions, owned teams, bids and stats stay attached.
// Users without an email (old guest accounts) cannot sign in again and are left as they are, unless
// --assign-guest-emails is given: then they get <name>@local.test and become normal email accounts.
//
// New passwords are written only to server/.data/firebase-test-accounts.local.json (git-ignored),
// never printed. If the emulator's accounts are lost, re-running with --apply recreates them with
// the same uid and password from that file.
//
// Safety: refuses a real Firebase project (emulator only) and a remote MONGODB_URI. Take a backup
// of server/.data/mongo before --apply.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { firebaseAuth } from '../firebase.js';

const APPLY = process.argv.includes('--apply');
const ASSIGN_GUEST_EMAILS = process.argv.includes('--assign-guest-emails');
const CREDS_FILE = path.resolve(config.memoryDbPath, '..', 'firebase-test-accounts.local.json');

function die(msg) {
  console.error(`[link] ${msg}`);
  process.exit(1);
}

if (!config.authEmulatorHost) die('FIREBASE_AUTH_EMULATOR_HOST is not set: this script only works with the Auth emulator.');
if (!config.firebaseProjectId.startsWith('demo-')) die(`Refusing non-demo Firebase project "${config.firebaseProjectId}".`);
if (config.mongoUri) die('MONGODB_URI is set: this script only works with the local embedded database.');

// Own connection (no automatic index sync) so a dry run does not change the database.
const { MongoMemoryServer } = await import('mongodb-memory-server');
const dbPath = path.resolve(config.memoryDbPath);
if (!fs.existsSync(dbPath)) die(`No local database at ${dbPath}`);
const mongod = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger', port: 27027 } });
await mongoose.connect(mongod.getUri('ipl_auction'), { autoIndex: false, autoCreate: false });
const db = mongoose.connection.db;

async function emulatorUp() {
  try {
    const r = await fetch(`http://${config.authEmulatorHost}/`, { signal: AbortSignal.timeout(2000) });
    return r.ok || r.status < 500;
  } catch {
    return false;
  }
}
async function firebaseUserOrNull(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e.code === 'auth/user-not-found') return null;
    throw e;
  }
}

try {
  const users = await db.collection('users').find({}).sort({ createdAt: 1 }).toArray();
  const up = await emulatorUp();
  if (APPLY && !up) die(`Auth emulator not reachable at ${config.authEmulatorHost}. Start it with: npm run emulators:auth`);
  const creds = fs.existsSync(CREDS_FILE) ? JSON.parse(fs.readFileSync(CREDS_FILE, 'utf8')) : {};

  const plan = [];
  const taken = new Set(users.map((u) => u.email).filter(Boolean));
  const placeholderFor = (u) => {
    const slug = String(u.name || 'player').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || 'player';
    let email = `${slug}@local.test`;
    for (let n = 2; taken.has(email); n++) email = `${slug}.${n}@local.test`;
    taken.add(email);
    return email;
  };
  for (const u of users) {
    const usage = {
      auctionsHosted: await db.collection('auctions').countDocuments({ host: u._id }),
      teamsOwned: await db.collection('teams').countDocuments({ owner: u._id }),
    };
    let action;
    let fb = null;
    if (u.firebaseUid) {
      fb = up ? await firebaseUserOrNull(() => firebaseAuth().getUser(u.firebaseUid)) : undefined;
      action = fb === null && u.email && creds[u.email] ? 'recreate-firebase-account' : 'already-linked';
    } else if (u.email) {
      fb = up ? await firebaseUserOrNull(() => firebaseAuth().getUserByEmail(u.email)) : undefined;
      action = 'link';
    } else if (ASSIGN_GUEST_EMAILS) {
      u.newEmail = placeholderFor(u);
      fb = up ? await firebaseUserOrNull(() => firebaseAuth().getUserByEmail(u.newEmail)) : undefined;
      action = 'link (placeholder email)';
    } else {
      action = 'skip (guest, no email)';
    }
    plan.push({ u, usage, action, fb });
  }

  console.log(`[link] ${APPLY ? 'APPLY' : 'DRY RUN'} — database ${dbPath}, Auth emulator ${config.authEmulatorHost} (${up ? 'reachable' : 'NOT running'})`);
  console.table(plan.map(({ u, usage, action, fb }) => ({
    id: u._id.toString(),
    name: u.name,
    email: u.email || (u.newEmail ? `${u.newEmail} (new)` : '-'),
    role: u.role,
    guest: Boolean(u.isGuest),
    passwordHash: Boolean(u.passwordHash),
    firebaseUid: u.firebaseUid || '-',
    firebaseAccount: fb === undefined ? 'unknown (emulator off)' : fb ? 'exists' : 'none',
    hosted: usage.auctionsHosted,
    teams: usage.teamsOwned,
    action,
  })));

  if (!APPLY) {
    console.log('[link] Dry run only: nothing was written. Re-run with --apply after backing up server/.data/mongo.');
  } else {
    await db.collection('users').createIndex({ firebaseUid: 1 }, { unique: true, partialFilterExpression: { firebaseUid: { $type: 'string' } } });
    for (const p of plan) {
      const { u } = p;
      if (p.action === 'link' || p.action === 'link (placeholder email)') {
        const email = u.email || u.newEmail;
        let fb = p.fb;
        if (!fb) {
          const password = crypto.randomBytes(12).toString('base64url');
          fb = await firebaseAuth().createUser({ email, emailVerified: true, displayName: u.name, password });
          creds[email] = { uid: fb.uid, password, name: u.name };
        }
        const r = await db.collection('users').updateOne(
          { _id: u._id, firebaseUid: { $exists: false } },
          {
            $set: { firebaseUid: fb.uid, authProvider: 'password', updatedAt: new Date(), ...(u.newEmail ? { email, isGuest: false } : {}) },
            $unset: { passwordHash: '' },
          },
        );
        console.log(`[link] ${email}: ${r.modifiedCount ? 'linked' : 'NOT linked (changed meanwhile)'} -> ${fb.uid}`);
      } else if (p.action === 'recreate-firebase-account') {
        const c = creds[u.email];
        await firebaseAuth().createUser({ uid: u.firebaseUid, email: u.email, emailVerified: true, displayName: u.name, password: c.password });
        console.log(`[link] ${u.email}: Firebase account recreated with uid ${u.firebaseUid}`);
      }
    }
    fs.writeFileSync(CREDS_FILE, `${JSON.stringify(creds, null, 2)}\n`, { mode: 0o600 });

    // Verify: same users, same ownership, no password hashes on linked users.
    const after = await db.collection('users').find({}).toArray();
    const problems = [];
    for (const p of plan) {
      const a = after.find((x) => x._id.equals(p.u._id));
      if (!a) problems.push(`${p.u._id} missing`);
      else if (a.firebaseUid && 'passwordHash' in a) problems.push(`${a.email} still has a password hash`);
      if ((await db.collection('auctions').countDocuments({ host: p.u._id })) !== p.usage.auctionsHosted) problems.push(`${p.u._id} hosted auctions changed`);
      if ((await db.collection('teams').countDocuments({ owner: p.u._id })) !== p.usage.teamsOwned) problems.push(`${p.u._id} owned teams changed`);
    }
    if (after.length !== users.length) problems.push(`user count ${users.length} -> ${after.length}`);
    console.log(problems.length ? `[link] VERIFY FAILED:\n  ${problems.join('\n  ')}` : `[link] Verified: ${after.length} users, ownership unchanged, no password hashes on linked users.`);
    console.log(`[link] Sign-in details for the linked accounts: ${CREDS_FILE} (local only, git-ignored).`);
    if (problems.length) process.exitCode = 1;
  }
} finally {
  // The embedded mongod is stopped abruptly; force WiredTiger to flush so --apply writes survive.
  if (APPLY) await db.admin().command({ fsync: 1 }).catch((e) => console.error('[link] fsync failed:', e.message));
  await mongoose.disconnect();
  await mongod.stop();
}
