# IPL Auction Simulator

A full-stack, real-time cricket player auction game. Act as a franchise owner, bid against
nine AI owners (Solo) or your friends (Friends mode, room codes over Socket.IO), and build the
strongest balanced squad within your purse.

**Play it:** https://kruthikpranavtr.github.io/ipl-auction-simulator/ or https://ipl-auction-simulator-siet-aiml.vercel.app (Solo and Friends mode, no server). In Friends mode the host's browser runs the auction and the others connect to it with WebRTC (introduced by the free PeerJS broker) or, where a network blocks that, through encrypted messages over free public MQTT brokers (`VITE_RELAYS` sets your own), so the host must keep the page open. Accounts and the admin panel need the server.

> Fan-made project. Not affiliated with the IPL, BCCI or any franchise. Team names in the app are fictional.

## Features

- **Server-authoritative auction engine** — timers, bid validation, budget/role/overseas rules,
  sold/unsold, bid history, pause/resume, host nomination, optional re-auction of unsold players.
- **Mini Auction 2027** (public site): every team starts with its real kept squad and purse, and 68 players are auctioned.
- **Mega and Quick auctions**, started from one form on the home page.
- **Playing 12**: pick an XI and an impact player after the auction and save the team card as an image.
- **Daily data** (`.github/workflows/daily-data.yml`): every morning injuries, replacement players and new freely licensed
  photos are read from Wikipedia and Wikimedia Commons, saved to `scripts/data/live-2027.json` and `player-photos.json`, and the
  public site is rebuilt. Auction-day squads and prices never change. The Express server does not read the daily file yet.
- **Team colours**: the site takes the colours of the team you pick, with an original crest for each of the ten fictional teams
  (real franchise logos are trademarks and are not used). Fixed colour sets: royal blue, maroon and gold, outfield green.
- **2027 squads page**: the ten real squads, prices and purses.
- **Solo mode** — 9 AI owners with Easy / Medium / Hard bidding (market valuation, role needs,
  scarcity, competition-aware caps, dynamic budget, jump bids).
- **Bowling type** — bowlers are shown as fast bowlers, medium pacers or spinners, and fast bowlers and spinners are separate auction sets.
- **Own photos** — put `Player Name.jpg` in `client/src/players/`.
- **Retentions** — before a mega auction every team keeps up to 6 players (5 capped, 2 uncapped) for ₹18/14/11/18/14 Cr and ₹4 Cr, as in the 2025 IPL mega auction. Free places are right-to-match cards, with one last raise for the highest bidder. Public site only.
- **10+1 rooms** — a host without a team chooses the sets and players and brings down the hammer. Public site only.
- **Security** — in rooms every friend has his own encrypted channel to the host (`client/src/lib/secure.js`), the invite link proves who the host is, and the site has a strict Content Security Policy. The host's browser is the referee, so only join hosts you trust.
- **Friends mode** — create a room, share a 6-character code, claim teams, ready-up, live bidding,
  presence, reconnection with full state, AI autopilot for disconnected owners.
- **Player database** — all 249 players of the IPL 2027 squads, after the December 2026 auction (name,
  nationality, role, batting/bowling style, team, real 2027 price), with licensed photos where available.
  Category chips, search, team/country/overseas filters, sort, detail view. CSV/JSON import.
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
| Team, 2027 price, base price of the 68 players sold on 16 December 2026 | iplt20.com sold list (`scripts/data/players-ipl2027.csv`), checked against a second list |
| Retained players and their price, nationality, role, batting/bowling style | Wikipedia team and 2027 personnel pages, read on 23 December 2026 |
| Base price of retained players | **Simulator value**: retained players have no official base price |
| Rating | **Simulator value**, not official. Fitted from the 2027 price; players from the older list keep two thirds of their earlier rating |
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
