# IPL Auction Simulator

A full-stack, real-time cricket player auction game. Act as a franchise owner, bid against
nine AI owners (Solo) or your friends (Friends mode, room codes over Socket.IO), and build the
strongest balanced squad within your purse.

> Fan-made project. Not affiliated with the IPL, BCCI or any franchise. Team names in the app are fictional.

## Features

- **Server-authoritative auction engine** — timers, bid validation, budget/role/overseas rules,
  sold/unsold, bid history, pause/resume, host nomination, optional re-auction of unsold players.
- **Solo mode** — 9 AI owners with Easy / Medium / Hard bidding (market valuation, role needs,
  scarcity, competition-aware caps, dynamic budget, jump bids).
- **Friends mode** — create a room, share a 6-character code, claim teams, ready-up, live bidding,
  presence, reconnection with full state, AI autopilot for disconnected owners.
- **Player database** — 231 players from the IPL 2025 squads (name, nationality, role, batting/bowling
  style, 2025 team) across all four categories, with licensed photos where available. Category chips,
  search, team/country/overseas filters, sort, detail view. CSV/JSON import.
- **Team dashboard & comparison** — purse, role counts vs requirements, overseas, best XI, strength score.
- **Results** — rankings podium, highest/lowest-priced player, best-balanced squad, spending, role distribution.
- **Admin panel** — players CRUD, inline rating/base-price edits, imports, auction history, live rooms, user roles.
- **Firebase Authentication** — email/password sign-up with email verification, log in, guest
  (anonymous) play and password reset. The server verifies Firebase ID tokens on every protected
  route and socket connection; passwords never reach the app server.
- **MongoDB persistence** — every bid, sale and event is stored; auction snapshots survive server restarts
  (restored paused so nobody loses a lot unfairly).

## Data honesty

| Field | Source |
|---|---|
| Name, nationality, role, batting/bowling style, 2025 team | IPL 2025 squads (`scripts/data/players-ipl2025.csv`). Sources, revisions and review notes: [`scripts/data/PLAYER_DATA_REPORT.md`](scripts/data/PLAYER_DATA_REPORT.md) |
| Rating, base price | **Simulator demo values**, not official |
| IPL statistics | **Not bundled.** Import from a verified, licensed source via the admin panel |
| Photos | Free-licensed images from **Wikimedia Commons** (CC BY / CC BY-SA / CC0 / public domain / GODL-India), linked with author and licence for every photo. Players without a free photo get a default avatar |

All demo data is flagged `isDemo: true` and labelled in the UI.

## Tech

React 18 + Vite + Tailwind CSS v4 · Firebase Authentication · Node.js + Express · Socket.IO · Firebase Admin SDK · MongoDB (Mongoose) · npm workspaces.

```
client/   React app (pages, components, hooks, lib)
server/   Express API, Mongoose models, controllers, routes, services, socket handlers
shared/   Pure auction engine, AI engine, rules, stats — used by server AND client, no UI/IO
scripts/  Player dataset (CSV)
docs/     Database, local development and deployment guides
```

## Quick start

```bash
npm install
cp server/.env.example server/.env   # optional locally; set ADMIN_EMAIL for an admin account
npm run dev                    # Auth emulator on :9099, API on :4000, web on :5173
```

No MongoDB installed? Leave `MONGODB_URI` empty: in development the server starts an embedded
`mongod` (via `mongodb-memory-server`, ~600 MB download on first run) persisted to `server/.data/`.
The player dataset is seeded automatically when the database is empty. Sign-in runs against the
local Firebase Auth emulator, so no Firebase project is needed for development.

## Tests

```bash
npm test             # engine + server tests
npm run test:auth    # real Firebase tokens against the Auth emulator
```

- `shared/test` — engine unit tests: increments, valid/invalid bids, simultaneous bids, budget reserve,
  squad/overseas limits, pause/resume, re-auction, completion, and a full 10-team AI simulation
  (no negative purses, no duplicate purchases, purse + spend = budget).
- `server/test` — integration tests against a real MongoDB: Firebase token checks on routes and sockets, profile linking, admin-only imports, solo auction with
  AI bids and DB-mirrored purses/squads, multiplayer room join / team claim / synced bidding /
  simultaneous bids / reconnection, restart recovery, disconnect autopilot.

## Docs

- [Local development](docs/LOCAL_DEVELOPMENT.md)
- [Firebase Authentication](docs/FIREBASE_AUTH.md)
- [Database setup & schema](docs/DATABASE.md)
- [Deployment (Vercel + Render)](docs/DEPLOYMENT.md)
- [API & socket reference](docs/API.md)
