# API & socket reference

All REST routes are under `/api`. Auth: `Authorization: Bearer <Firebase ID token>` (see [FIREBASE_AUTH.md](FIREBASE_AUTH.md)). Errors: `{ error: { message, code, details? } }`.

## REST
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/session` | Firebase token | `{ name? }` — find, link or create the MongoDB profile for the signed-in Firebase user → `{ user, created, linked }` |
| GET | `/auth/me` | user | |
| GET | `/players` | – | `q, role, nationality, overseas, available, team, minRating, sort, page, limit` |
| GET | `/players/:id` | – | |
| POST | `/players` · PUT/DELETE `/players/:id` | admin | |
| POST | `/players/import` | admin | `{ format: 'csv'|'json', data, dataSource? }` |
| POST | `/auctions` | user | Solo: `{ name, rules?, teams?, aiDifficulty, userTeamIndex }` |
| GET | `/auctions` | user | auctions I host or joined |
| GET | `/auctions/:id` | participant | config + live snapshot + catalog |
| POST | `/auctions/:id/start|pause|resume|end` | host | |
| POST | `/auctions/:id/nominate` | host | `{ playerId }` — move to front of queue |
| POST | `/auctions/:id/bid` | owner | `{ amount }` integer lakhs |
| GET | `/auctions/:id/results` | participant | rankings, highlights, squads |
| GET | `/auctions/:id/bids` · `/events` | participant | history / audit log |
| POST | `/rooms` | user | Friends room: same body as auctions (no mode) |
| POST | `/rooms/join` | user | `{ code }` |
| GET | `/rooms/:idOrCode` | participant | |
| GET | `/admin/overview|auctions|rooms|users` · PATCH `/admin/users/:id/role` | admin | |

Rate limits: 300 req/min per IP globally, 30 session calls / 15 min, 8 bids/s.

## Socket.IO
Connect with `io(url, { auth: { token } })` where `token` is a Firebase ID token. The server emits
`auth:expired` and disconnects when it expires; send `auth:refresh` `{ token }` with a renewed token to stay connected. Every client→server event takes an ack callback
returning `{ ok: true, ... }` or `{ ok: false, error, message }`.

| Client → server | Payload |
|---|---|
| `room:join` | `{ code }` → `{ room }` |
| `room:claimTeam` | `{ code, teamId }` |
| `room:ready` | `{ code, ready }` |
| `room:updateTeam` (host) | `{ code, teamId, patch: { aiDifficulty?, name?, shortName?, color? } }` |
| `room:start` (host) | `{ code, force? }` → `{ auctionId }` |
| `room:leave` | `{ code }` |
| `auction:join` | `{ auctionId }` → `{ meta, myTeamId, isHost, state, catalog, online }` |
| `auction:bid` | `{ auctionId, amount }` |
| `auction:control` (host) | `{ auctionId, action: 'start'|'pause'|'resume'|'end'|'nominate'|'skip'|'playout', playerId? }` |

| Server → client | |
|---|---|
| `room:state`, `room:started` | lobby updates / auction began |
| `auction:state` | full public state (teams, purses, squads, lot, timers with `serverNow` for clock sync) |
| `auction:event` | `lot`, `bid`, `sold`, `unsold`, `paused`, `resumed`, `autopilot`, `completed` (for animations) |
| `auction:presence` | `{ online: [userId] }` |
