# Firebase Authentication

Sign-in uses **Firebase Authentication**. Everything else — players, auctions, teams, bids, squads,
rooms, results and user profiles — stays in **MongoDB**. Firestore and Firebase Storage are not used.

| Layer | What it does |
|---|---|
| Client (`client/src/lib/firebase.js`, `context/AuthContext.jsx`) | Firebase Web SDK: sign up (email/password + verification email), log in, guest (anonymous), password reset, log out. Passwords go only to Firebase, never to the app server. |
| Server (`server/src/firebase.js`, `middleware/auth.js`) | Firebase Admin SDK verifies the ID token on every protected REST route and Socket.IO connection. The user's identity comes **only** from the verified token. |
| MongoDB (`User`) | Profile linked by `firebaseUid` (unique). Role (`user`/`admin`), name and stats live here. No passwords or password hashes are stored. |

## Flow

1. The client signs in with Firebase and gets an ID token (valid 1 hour, refreshed automatically).
2. It calls `POST /api/auth/session` with `Authorization: Bearer <ID token>`. The server verifies the
   token and finds the MongoDB user by `firebaseUid`, or links an existing user with the same
   **verified** email (removing any old password hash), or creates a new profile.
3. Every API request sends the current token; a `401 TOKEN_EXPIRED` is retried once with a fresh token.
4. Socket.IO sends the token in the handshake (`auth.token`). The server disconnects the socket when
   the token expires (`auth:expired`) unless the client sends a renewed one with `auth:refresh`
   (the client does this automatically whenever Firebase renews the token).

Authorization is unchanged: routes and socket events still compare MongoDB `_id`s (host, team owner,
participant) and the MongoDB `role`. Roles are never taken from the client or from token claims.

**Admin:** set `ADMIN_EMAIL` on the server. The user with that email becomes admin once they sign in
with a **verified** email. `npm run make-admin -w server -- <email>` promotes an existing user.

**Error codes** (`{ error: { code } }`): `UNAUTHORIZED` (no token), `INVALID_TOKEN`, `TOKEN_EXPIRED`,
`TOKEN_REVOKED`, `USER_DISABLED`, `PROFILE_NOT_LINKED` (call `/auth/session` first),
`EMAIL_NOT_VERIFIED` (an existing account with that email needs verification before linking),
`EMAIL_IN_USE`.

## Local development (Auth emulator)

No Firebase project is needed locally. `npm run dev` starts the **Auth emulator** (127.0.0.1:9099,
UI at http://127.0.0.1:4001/auth) with the demo project `demo-ipl-auction`, plus the API and the web app.
Java is not required.

- Emulator accounts are saved to `firebase/emulator-data/` (git-ignored) when the emulator stops
  normally (Ctrl+C) and loaded on the next start.
- Verification and password-reset emails are not sent; the emulator prints their links in its log.
- `npm run emulators:auth` starts only the emulator.

### Linking pre-Firebase users

`npm run link-firebase-users -w server` (dry run) lists MongoDB users without a `firebaseUid`.
With `-- --apply` it creates matching emulator accounts, links them and removes old password hashes;
`--assign-guest-emails` also gives old email-less guests a `<name>@local.test` address. New passwords
are written only to `server/.data/firebase-test-accounts.local.json` (git-ignored). The script refuses
real Firebase projects and remote databases. Back up `server/.data/mongo` first.

## Production

Server environment:

| Key | Notes |
|---|---|
| `FIREBASE_PROJECT_ID` | **Required** in production. Only the project ID is needed to verify tokens — no service-account key. |
| `FIREBASE_AUTH_EMULATOR_HOST` | Must **not** be set in production (the server refuses to start). |
| `ADMIN_EMAIL` | Optional first admin. |

Client build environment (public identifiers, not secrets): `VITE_FIREBASE_API_KEY`,
`VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`.
In the Firebase console enable the **Email/Password** and **Anonymous** sign-in providers and add the
frontend domain to **Authorized domains**. Creating that project is a separate, manual step.

## Tests

```bash
npm test             # engine + server tests (server tests use a fake token verifier)
npm run test:auth    # starts the Auth emulator and verifies real Firebase tokens end to end
```
