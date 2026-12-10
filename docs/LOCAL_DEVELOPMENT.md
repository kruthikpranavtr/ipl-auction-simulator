# Local development

Requirements: Node.js 20+ (tested on 24), npm 10+.

```bash
npm install
npm run dev
```

- Firebase Auth emulator: 127.0.0.1:9099 (UI http://127.0.0.1:4001/auth) — no Firebase project needed
- API: http://localhost:4000 (health: `/api/health`)
- Web: http://localhost:5173 — Vite proxies `/api` and `/socket.io` to the API, so no CORS setup is needed.

## Environment

Copy `server/.env.example` to `server/.env`. All keys are optional in development:

| Key | Dev default | Notes |
|---|---|---|
| `MONGODB_URI` | empty → embedded MongoDB | Set to a local/Atlas URI to use a real server |
| `FIREBASE_PROJECT_ID` | `demo-ipl-auction` | **Required** in production |
| `FIREBASE_AUTH_EMULATOR_HOST` | `127.0.0.1:9099` for `demo-` projects | Never set in production |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Comma-separated allowed origins for CORS/Socket.IO |
| `ADMIN_EMAIL` | empty | That user becomes admin after signing in with a verified email |

Client: `client/.env` → `VITE_API_URL` and `VITE_FIREBASE_*` (leave all empty locally to use the emulator).

## Useful scripts

```bash
npm run seed                                   # (re)import scripts/data/players-ipl2025.csv (upsert)
npm run make-admin -w server -- you@example.com # promote a signed-up user to admin
npm run link-firebase-users -w server          # dry run: link pre-Firebase users (see FIREBASE_AUTH.md)
npm test                                       # engine + server tests
npm run test:auth                              # real Firebase tokens against the Auth emulator
npm run build                                  # production build of the client
```

## Playing multiplayer locally

Open the app in two different browser profiles (or one normal + one private window) so each has its
own Firebase sign-in. Create a Friends room in one, join with the code in the other.

## Architecture notes

- `shared/src/engine.js` is a pure state machine (time is passed in), so it is unit-testable and reused
  by the client for instant bid pre-checks. The server remains the only authority.
- `server/src/services/auctionManager.js` owns one runtime per live auction: server timers, AI scheduling,
  Socket.IO broadcasts and an ordered DB write queue. Validation + mutation of a bid happen synchronously
  on the event loop, so simultaneous bids are serialised and the second identical bid is rejected.
- Money is always **integer lakhs** (₹1 Cr = 100).
