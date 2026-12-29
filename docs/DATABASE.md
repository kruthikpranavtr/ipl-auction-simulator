# Database

MongoDB via Mongoose. Collections and key indexes:

| Model | Purpose | Notable indexes / constraints |
|---|---|---|
| `User` | Profiles (registered or guest), role `user`/`admin`, stats | unique partial indexes on `email` and `firebaseUid`; **no passwords** — sign-in is Firebase Authentication |
| `Player` | Player database | unique `(name, season)`; `(role, rating)`; text index; `basePrice` integer lakhs |
| `Auction` | Config (`rules`), host, participants, status, **engine snapshot** (`state`) | `(status, updatedAt)`, `host`, `participants` |
| `Team` | One per franchise slot in an auction; owner (user or AI), difficulty, purse | unique `(auction, index)`; `(auction, owner)` |
| `Squad` | One row per purchased player | **unique `(auction, player)`** — a player can never be bought twice |
| `Bid` | Every accepted bid | unique `(auction, lotNumber, amount)` |
| `AuctionRoom` | Multiplayer room: code, participants, ready/presence | unique `code` |
| `AuctionEvent` | Append-only audit log (lot, bid result, sold, unsold, pause, autopilot…) | unique `(auction, seq)` |
| `GameResult` | Final rankings & highlights per auction | unique `auction` |

## Consistency

- The in-memory engine is authoritative while an auction is live; every change is mirrored to MongoDB
  through an **ordered per-auction write queue**.
- Purse deduction uses a conditional atomic update:
  `Team.updateOne({ _id, purse: { $gte: price } }, { $inc: { purse: -price, squadCount: 1 } })`,
  so a purse can never go negative even if a write were replayed.
- The full engine snapshot is written to `Auction.state` after every bid and lot change. On restart,
  `running` auctions are reloaded as `paused`.
- Currency is stored as integer lakhs everywhere — no floating point.

Back up `server/.data/mongo` by copying the folder while the server is stopped.

## Setup options

1. **Development, nothing installed** — leave `MONGODB_URI` empty; an embedded `mongod` runs with data in `server/.data/mongo`.
2. **Local MongoDB** — `MONGODB_URI=mongodb://127.0.0.1:27017/ipl_auction`.
3. **MongoDB Atlas (production)** — create a free/shared cluster, a database user, allow Render's egress
   (or `0.0.0.0/0` with a strong password), and use the `mongodb+srv://…/ipl_auction` URI.

Players are seeded from `scripts/data/players-ipl2027.csv` when the collection is empty. Re-run
`npm run seed` to upsert the CSV again (it updates by `name + season`).

## Import format

CSV headers (or JSON keys): `name, nationality, role, basePrice, rating` required;
optional `battingStyle, bowlingStyle, previousTeam, season, available, isDemo, photoUrl, photoCredit, photoSourceUrl, dataSource` (photo URLs must be `https://`)
and stats as `stats_matches, stats_runs, stats_battingAverage, stats_strikeRate, stats_wickets, stats_economy, stats_bowlingAverage, stats_source`
(JSON: nested `stats` object). Invalid rows are reported per row; valid rows are still imported.
