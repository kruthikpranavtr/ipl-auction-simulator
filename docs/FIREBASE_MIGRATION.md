# Firebase migration — plan and local emulator setup

Branch: `feature/firebase-migration` (from `main`). `main` keeps running on MongoDB until the
migration is verified; the `feature/supabase-migration` branch is kept untouched for reference.

## Target architecture

| Layer | Technology | Notes |
|---|---|---|
| Frontend | React + Vite + Tailwind, **Firebase Hosting** | Firebase JS SDK only for sign-in; all game actions go to the backend |
| Backend | Node.js + Express + Socket.IO + **Firebase Admin SDK**, **Cloud Run** | Sole authority for bids, timers, AI, purses, rooms; verifies Firebase ID tokens |
| Database | **Cloud Firestore** | Written only by the backend (Admin SDK). Clients: read-only via Security Rules |
| Auth | **Firebase Authentication** | Email/password + anonymous (guests). Admin = custom claim set server-side |
| Storage | **Cloud Storage for Firebase** | Licensed player photos; public read, backend-only upload |

Unchanged: `shared/` (auction engine, AI, stats), all frontend screens, Socket.IO events, rooms,
timers, reconnection and AI autopilot.

## Firestore data model

```
users/{uid}                          profile + stats (no role field; admin is a token claim)
players/{playerId}                   catalogue; photoPath → Storage player-photos/
auctions/{auctionId}                 meta, rules, state snapshot, stateVersion, status, updatedAt
  ├ teams/{t0..t9}                    purse, initialPurse, squadCount, owner
  ├ participants/{uid}                membership + room status (teamId, ready, connected, lastSeen)
  ├ squads/{playerId}                 deterministic id: a player can be bought once per auction
  ├ bids/{lot}_{amount}               deterministic id: no duplicate amounts on a lot
  └ auction_events/{seq}              deterministic id: ordered, append-only audit log
auction_rooms/{CODE}                 the room code IS the document id (unique by construction)
results/{auctionId}                  one result per auction
```

Large maps (`auctions.state`, `rules`, `auction_events.payload`, `results.summary`, `players.stats`)
are exempt from indexing (`firebase/firestore.indexes.json`) to keep writes cheap and well under
Firestore's per-document index limits. A full 10-team / 167-player state snapshot is ~39 KB
(limit: 1 MiB).

## Transaction design (F2/F4)

Every money- or ownership-changing operation is one Firestore transaction (Admin SDK):

| Operation | Reads | Writes (all-or-nothing) |
|---|---|---|
| place bid | auction (status, stateVersion), team (purse), squads/{player} | bids/{lot}_{amount} (create-only), auction_events/{seq}, auction state |
| sell player | auction, team, top bid of the lot | team purse −price (refused if it would go negative), squads/{player} (create-only), event, state |
| join room / claim team | room, participants, team | participant, team owner, previous team released |
| finalize | auction, results/{id} | results (create-only → idempotent), user stats, room closed, state |

Flow per action: the engine validates in memory → the transaction commits → only then Socket.IO
broadcasts. If the commit fails, the in-memory change is rolled back and nothing is broadcast.
One auction's writes are queued in order by the server, so its own transactions never contend.

## Recovery requirement (added at approval)

After a backend restart (deploy, crash, Cloud Run instance replacement) everything needed to
continue must be recoverable from Firestore alone:

1. **Active auctions** — on boot, query `auctions where status in [running, paused]`, load each
   `state` snapshot (written in the same transaction as every bid/sale, so never behind the DB).
2. **Participants and team ownership** — `auctions/{id}/participants` and `teams` (owner, purse,
   squad count); cross-checked against the snapshot, with any mismatch logged and the
   transactional collections (teams/squads) treated as the source of truth for money.
3. **Room state** — `auction_rooms/{code}` (status) and participant `ready` / `teamId`;
   `connected` is reset to false and re-established as sockets reconnect.
4. **Timer state** — the snapshot stores the lot's absolute `endsAt`; running auctions are restored
   as **paused** (as today) and the host resumes. Today the engine gives a resumed lot its remaining
   time with a 5-second minimum, so downtime can eat into a lot's clock. F4 will also persist the
   remaining time with every write and restore from that, so a lot gets back the time it had when
   the server went down.
5. **Event sequence** — continues from the highest `auction_events/{seq}`.
6. **AI autopilot** — re-armed for human teams whose owners do not reconnect within the grace period.

## Test plan

| Phase | Tests |
|---|---|
| F1 (done) | Emulator environment (Auth email/password + anonymous, Firestore, Storage); Security Rules for every collection and Storage path |
| F2 | Repository layer on the Firestore emulator: **simultaneous bids** (N parallel, exactly one accepted), **duplicate purchases** (parallel sales of one player → one succeeds), **purse validation** (never negative; purse + spent = budget), **transaction failures** (forced failure mid-transaction leaves no partial writes), deterministic-id conflicts |
| F3 | ID-token verification, guest sign-in, admin claim, revoked tokens, socket auth + token refresh |
| F4 | Commit-then-broadcast with in-memory rollback on failure; **recovery after server restart** (all six points above); solo auction with 9 AI teams; friends room, ready, claim, reconnection, autopilot; timer sync |
| F6 | Migration script: counts, references, purse consistency, sold-player ownership, bcrypt import on the dev project |
| F7 | Full regression: 12 engine tests + the 6 existing integration scenarios on Firestore + all of the above; browser run on emulators |

The existing MongoDB tests stay in `npm test` until Firestore fully replaces MongoDB.

## Phases

| Phase | Scope | Status |
|---|---|---|
| F1 | Branch, Firebase config, rules, indexes, emulator test setup | Done (emulator tests need Java — see below) |
| F2 | Firestore repository layer + transactions | Awaiting approval |
| F3 | Firebase Auth (backend + frontend), guests, admin claims, socket auth | |
| F4 | Auction runtime on Firestore (commit-then-broadcast), rooms, recovery | |
| F5 | Player photo upload to Storage (admin) | |
| F6 | MongoDB → Firestore migration script + verification | |
| F7 | Full test pass + browser verification | |
| F8 | Dockerfile, Cloud Run + Hosting config, docs. **No deploy without approval** | |

## Local emulator setup

Requirements: Node 20+, **Java 21** (JDK, e.g. Eclipse Temurin) on `PATH` — the Firestore and
Storage emulators are Java programs. The Firebase CLI is a dev dependency (`npx firebase`).

```powershell
java -version                 # must print 21 (or newer)
npm install
npm run test:firebase         # starts Auth/Firestore/Storage emulators, runs rules + emulator tests, stops them
npm run emulators             # or: keep emulators running; UI at http://127.0.0.1:4001
```

| Emulator | Address |
|---|---|
| Auth | 127.0.0.1:9099 |
| Firestore | 127.0.0.1:8080 |
| Storage | 127.0.0.1:9199 |
| Emulator UI | http://127.0.0.1:4001 (4000 is the API server) |
| Hosting (later) | 127.0.0.1:5005 |

The project id is `demo-ipl-auction` (`.firebaserc`). The `demo-` prefix means the emulators never
contact a real Firebase project, and the test helpers refuse to run against any non-`demo-` id.

## Credentials

- Local development and tests need **no credentials** (emulators).
- On Cloud Run the backend uses the service's attached service account (Application Default
  Credentials) — no key file.
- If a key file is ever needed locally, keep it outside the repo; `.gitignore` blocks common
  service-account file names. The Firebase **web** config (apiKey, projectId…) is not a secret,
  but the API key will be restricted to the app's domains.
