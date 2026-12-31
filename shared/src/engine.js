/**
 * Pure, UI-independent auction engine.
 *
 * The engine mutates a plain JSON-serialisable state object and returns result objects.
 * The server is the only party that runs it authoritatively; clients only render the state.
 * Time is always passed in (`now`, epoch ms) so the engine is deterministic and testable.
 */
import { bowlingType } from './bowling.js';
import { RETENTION } from './retention.js';
import { AUCTION_STATUS, HOME_COUNTRY, ROLES } from './constants.js';
import { getIncrement } from './rules.js';

export const ERR = {
  NOT_RUNNING: 'AUCTION_NOT_RUNNING',
  NO_LOT: 'NO_ACTIVE_PLAYER',
  UNKNOWN_TEAM: 'UNKNOWN_TEAM',
  TIME_UP: 'BIDDING_CLOSED',
  ALREADY_HIGHEST: 'ALREADY_HIGHEST_BIDDER',
  TOO_LOW: 'BID_TOO_LOW',
  NOT_INTEGER: 'INVALID_AMOUNT',
  SQUAD_FULL: 'SQUAD_FULL',
  OVERSEAS_FULL: 'OVERSEAS_LIMIT',
  BUDGET: 'INSUFFICIENT_PURSE',
  JUMP_TOO_HIGH: 'BID_JUMP_TOO_HIGH',
  RTM_OPEN: 'RTM_OPEN',
  RTM_TURN: 'RTM_NOT_YOUR_TURN',
};

export const ERR_MESSAGES = {
  [ERR.NOT_RUNNING]: 'The auction is not running',
  [ERR.NO_LOT]: 'No player is currently under the hammer',
  [ERR.UNKNOWN_TEAM]: 'You do not control a team in this auction',
  [ERR.TIME_UP]: 'Bidding has closed for this player',
  [ERR.ALREADY_HIGHEST]: 'You already hold the highest bid',
  [ERR.TOO_LOW]: 'Bid is lower than the minimum next bid',
  [ERR.NOT_INTEGER]: 'Bid amount must be a positive whole number of lakhs',
  [ERR.SQUAD_FULL]: 'Your squad is full',
  [ERR.OVERSEAS_FULL]: 'Overseas player limit reached',
  [ERR.BUDGET]: 'Not enough purse (including reserve to complete the minimum squad)',
  [ERR.JUMP_TOO_HIGH]: 'Bid jump is too large',
  [ERR.RTM_OPEN]: 'Bidding is over. The right-to-match card is being decided',
  [ERR.RTM_TURN]: 'It is not your turn to decide',
};

const MAX_JUMP_STEPS = 20; // guard against fat-finger bids

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Small seeded PRNG (mulberry32) so ordering is reproducible from a seed. */
export function seededRandom(seed) {
  let a = typeof seed === 'number' ? seed : hashString(String(seed));
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function isOverseas(player) {
  return player.overseas ?? (player.nationality && player.nationality !== HOME_COUNTRY);
}

const SET_NAMES = { BAT: 'Batters', AR: 'All-rounders', WK: 'Wicketkeepers', FAST: 'Fast bowlers', SPIN: 'Spinners', BOWL: 'Bowlers' };
// As in the real auction, fast bowlers and spinners are separate sets
const setOf = (p) => (p.role === 'BOWL' && p.bowls ? (p.bowls === 'spin' ? 'SPIN' : 'FAST') : p.role);

/** Order players for the auction according to rules.playerOrder. Gives every player the name of his set (player.set). */
export function orderPlayers(players, rules, seed = 'ipl') {
  for (const p of players) p.set = SET_NAMES[setOf(p)];
  const rnd = seededRandom(seed);
  if (rules.playerOrder === 'random') return shuffle(players, rnd);
  if (rules.playerOrder === 'rating') return players.slice().sort((a, b) => b.rating - a.rating);
  // 'sets': marquee set (top 10 by rating) first, then role sets in descending base price, shuffled inside each set
  const sorted = players.slice().sort((a, b) => b.rating - a.rating);
  const marquee = sorted.slice(0, Math.min(10, sorted.length));
  const rest = sorted.slice(marquee.length);
  for (const p of marquee) p.set = 'Marquee';
  const sets = [];
  const roleOrder = ['BAT', 'AR', 'WK', 'FAST', 'SPIN', 'BOWL'];
  const tiers = [
    (p) => p.basePrice >= 150,
    (p) => p.basePrice >= 75 && p.basePrice < 150,
    (p) => p.basePrice < 75,
  ];
  for (const [t, tier] of tiers.entries()) {
    for (const role of roleOrder) {
      const set = rest.filter((p) => setOf(p) === role && tier(p));
      for (const p of set) p.set = `${SET_NAMES[role]} ${t + 1}`;
      if (set.length) sets.push(shuffle(set, rnd));
    }
  }
  return [...shuffle(marquee, rnd), ...sets.flat()];
}

/**
 * Build a fresh auction state.
 * teams: [{ id, name, shortName, color, ownerType: 'human'|'ai', ownerId?, ownerName?, aiDifficulty? }]
 * players: [{ id, name, role, nationality, overseas?, basePrice, rating }]
 * A team may start with players it kept: retained: [{ player, price }], and with its own `purse` (what is left to spend).
 */
export function createAuctionState({ rules, teams, players, seed = 'ipl' }) {
  if (!teams?.length) throw new Error('At least one team is required');
  const effectiveBase = (p) => (rules.basePriceMode === 'flat' ? rules.flatBasePrice : p.basePrice);
  const toEntry = (p) => ({
    id: String(p.id),
    name: p.name,
    role: p.role,
    nationality: p.nationality,
    overseas: Boolean(isOverseas(p)),
    rating: Number(p.rating) || 50,
    basePrice: Math.max(1, Math.round(effectiveBase(p))),
    status: 'available',
    ...(p.role === 'BOWL' && p.bowlingStyle && { bowls: bowlingType(p.bowlingStyle) }),
    ...(p.formerTeam && { formerTeam: String(p.formerTeam), capped: Boolean(p.capped) }),
  });
  let pool = players.map(toEntry);
  const kept = teams.flatMap((t) => (t.retained || []).map((r) => ({ ...toEntry(r.player), status: 'retained', capped: Boolean(r.player.capped), soldTo: String(t.id), soldPrice: r.price })));
  if (rules.poolSize > 0 && pool.length > rules.poolSize) {
    pool = pool.sort((a, b) => b.rating - a.rating).slice(0, rules.poolSize);
  }
  const ordered = orderPlayers(pool, rules, seed);
  return {
    version: 0,
    status: AUCTION_STATUS.READY,
    phase: 'main',
    rules,
    teamOrder: teams.map((t) => String(t.id)),
    teams: Object.fromEntries(
      teams.map((t) => [
        String(t.id),
        {
          id: String(t.id),
          name: t.name,
          shortName: t.shortName,
          color: t.color,
          ownerType: t.ownerType || 'ai',
          ownerId: t.ownerId ? String(t.ownerId) : null,
          ownerName: t.ownerName || (t.ownerType === 'human' ? 'Owner' : 'AI'),
          aiDifficulty: t.aiDifficulty || 'medium',
          autoPilot: false,
          purse: t.purse ?? rules.budget - (t.retained || []).reduce((sum, r) => sum + r.price, 0),
          squad: (t.retained || []).map((r) => ({ playerId: String(r.player.id), price: r.price, retained: true })),
        },
      ]),
    ),
    players: Object.fromEntries([...ordered, ...kept].map((p) => [p.id, p])),
    queue: ordered.map((p) => p.id),
    totalLots: ordered.length,
    minBasePrice: ordered.length ? Math.min(...ordered.map((p) => p.basePrice)) : 0,
    lot: null,
    lotNumber: 0,
    lastResult: null,
    sold: [],
    unsold: [],
    nextLotAt: null,
    pausedRemainingMs: null,
    startedAt: null,
    completedAt: null,
  };
}

// ---------- queries ----------

export function squadCounts(state, teamId) {
  const team = state.teams[teamId];
  const counts = { BAT: 0, BOWL: 0, AR: 0, WK: 0, overseas: 0, total: 0 };
  for (const s of team.squad) {
    const p = state.players[s.playerId];
    if (!p) continue;
    counts[p.role] += 1;
    if (p.overseas) counts.overseas += 1;
    counts.total += 1;
  }
  return counts;
}

/** Money a team must keep aside to fill its minimum squad (after buying one more player). */
export function reserveFor(state, teamId) {
  const team = state.teams[teamId];
  const slotsAfter = Math.max(0, state.rules.minSquad - (team.squad.length + 1));
  return slotsAfter * state.minBasePrice;
}

/** Highest amount the team may legally bid right now on the current player. */
export function maxBidFor(state, teamId) {
  const team = state.teams[teamId];
  if (!team) return 0;
  return Math.max(0, team.purse - reserveFor(state, teamId));
}

export function minNextBid(state) {
  const lot = state.lot;
  if (!lot) return null;
  if (lot.currentBid === null) return lot.basePrice;
  return lot.currentBid + getIncrement(state.rules, lot.currentBid);
}

/** Whether a team is eligible to bid on the current player (ignores amount). */
export function eligibility(state, teamId) {
  const team = state.teams[teamId];
  if (!team) return { ok: false, error: ERR.UNKNOWN_TEAM };
  if (!state.lot) return { ok: false, error: ERR.NO_LOT };
  const player = state.players[state.lot.playerId];
  if (team.squad.length >= state.rules.maxSquad) return { ok: false, error: ERR.SQUAD_FULL };
  if (player.overseas && squadCounts(state, teamId).overseas >= state.rules.maxOverseas) {
    return { ok: false, error: ERR.OVERSEAS_FULL };
  }
  if (maxBidFor(state, teamId) < minNextBid(state)) return { ok: false, error: ERR.BUDGET };
  return { ok: true };
}

function teamCanStillBuy(state, teamId) {
  const team = state.teams[teamId];
  return team.squad.length < state.rules.maxSquad && team.purse >= state.minBasePrice;
}

// ---------- transitions ----------

function bump(state) {
  state.version += 1;
}

function makeLot(state, playerId, now) {
  const p = state.players[playerId];
  let basePrice = p.basePrice;
  if (state.phase === 'reauction' && state.rules.reauctionDiscountPct > 0) {
    basePrice = Math.max(1, Math.round((basePrice * (100 - state.rules.reauctionDiscountPct)) / 100));
  }
  state.lotNumber += 1;
  p.status = 'live';
  return {
    number: state.lotNumber,
    playerId,
    basePrice,
    currentBid: null,
    highestBidder: null,
    bids: [],
    openedAt: now,
    endsAt: now + state.rules.bidTimerSec * 1000,
    phase: state.phase,
  };
}

/** Start the auction. Returns { ok, error? }. */
export function startAuction(state, now) {
  if (state.status !== AUCTION_STATUS.READY && state.status !== AUCTION_STATUS.LOBBY) {
    return { ok: false, error: 'Auction already started' };
  }
  state.status = AUCTION_STATUS.RUNNING;
  state.startedAt = now;
  if (state.rules.hostPicks) bump(state); // the host brings in the first player
  else openNextLot(state, now);
  return { ok: true };
}

/**
 * Present the next player. Moves to the re-auction phase or completes the auction when the queue is empty.
 * Returns { type: 'lot'|'completed', ... }.
 */
export function openNextLot(state, now) {
  state.nextLotAt = null;
  const anyBuyer = state.teamOrder.some((id) => teamCanStillBuy(state, id));
  if (!anyBuyer) return completeAuction(state, now, 'All squads are full or out of purse');

  if (state.queue.length === 0) {
    if (state.phase === 'main' && state.rules.reauctionUnsold && state.unsold.length > 0) {
      state.phase = 'reauction';
      state.queue = state.unsold.map((u) => u.playerId);
      for (const id of state.queue) state.players[id].status = 'available';
      state.unsold = [];
    } else {
      return completeAuction(state, now, 'All players have been auctioned');
    }
  }
  const playerId = state.queue.shift();
  state.lot = makeLot(state, playerId, now);
  bump(state);
  return { type: 'lot', lot: state.lot };
}

/** Validate a bid without applying it. */
export function validateBid(state, teamId, amount, now) {
  if (state.status !== AUCTION_STATUS.RUNNING) return { ok: false, error: ERR.NOT_RUNNING };
  if (!state.lot) return { ok: false, error: ERR.NO_LOT };
  if (state.lot.rtm) return { ok: false, error: ERR.RTM_OPEN };
  if (!state.teams[teamId]) return { ok: false, error: ERR.UNKNOWN_TEAM };
  if (!Number.isSafeInteger(amount) || amount <= 0) return { ok: false, error: ERR.NOT_INTEGER };
  if (now >= state.lot.endsAt) return { ok: false, error: ERR.TIME_UP };
  if (state.lot.highestBidder === teamId) return { ok: false, error: ERR.ALREADY_HIGHEST };
  const min = minNextBid(state);
  if (amount < min) return { ok: false, error: ERR.TOO_LOW, minNext: min };
  const maxJump = min + getIncrement(state.rules, min) * MAX_JUMP_STEPS;
  if (amount > maxJump) return { ok: false, error: ERR.JUMP_TOO_HIGH };
  const elig = eligibility(state, teamId);
  if (!elig.ok) return elig;
  if (amount > maxBidFor(state, teamId)) return { ok: false, error: ERR.BUDGET };
  return { ok: true };
}

/**
 * Place a bid. Synchronous: validation and application happen atomically within one call,
 * so concurrent bids are serialised by the caller's event loop and the second identical bid is rejected as TOO_LOW.
 */
export function placeBid(state, teamId, amount, now, meta = {}) {
  const v = validateBid(state, teamId, amount, now);
  if (!v.ok) return v;
  const lot = state.lot;
  lot.currentBid = amount;
  lot.highestBidder = teamId;
  const bid = { teamId, amount, at: now, byUserId: meta.byUserId || null, isAI: Boolean(meta.isAI) };
  lot.bids.push(bid);
  lot.endsAt = Math.max(lot.endsAt, now + state.rules.bidResetSec * 1000);
  bump(state);
  return { ok: true, bid, lot };
}

/**
 * Hammer falls: SOLD to the highest bidder, or UNSOLD. When the player's former team may use a right-to-match card,
 * the lot stays open and the result is { type: 'rtm', step }. Calling it again ends the current step without an answer.
 */
export function closeLot(state, now) {
  const { lot } = state;
  if (!lot) return { ok: false, error: ERR.NO_LOT };
  // No answer in time: no card, no raise, no match
  if (lot.rtm) return lot.rtm.step === 'raise' ? settle(state, lot.rtm.teamId, now) : settle(state, lot.highestBidder, now);
  const former = rtmTeam(state);
  if (!former) return settle(state, lot.highestBidder, now);
  return rtmStep(state, lot.rtmPlan ? 'raise' : 'ask', now, former); // the owner may have played his card during the bidding
}

// ---------- right to match (RTM) ----------

/** Seconds that each side has to decide. */
export const RTM_SEC = 15;

/** Cards a team still has: every free place of its retentions (6, at most 5 capped and 2 uncapped) is one card. */
export function rtmCards(state, teamId) {
  const mine = state.teams[teamId].squad.filter((s) => s.retained || s.rtm).map((s) => state.players[s.playerId]);
  const capped = mine.filter((p) => p?.capped).length;
  const total = state.rules.rtm ? Math.max(0, RETENTION.max - mine.length) : 0;
  return { total, capped: Math.min(total, Math.max(0, RETENTION.maxCapped - capped)), uncapped: Math.min(total, Math.max(0, RETENTION.maxUncapped - (mine.length - capped))) };
}
/** Whether the team may take the current player for this price with a card. */
function canMatch(state, teamId, price) {
  const team = state.teams[teamId];
  const player = state.players[state.lot.playerId];
  if (!team || rtmCards(state, teamId)[player.capped ? 'capped' : 'uncapped'] < 1) return false;
  if (team.squad.length >= state.rules.maxSquad) return false;
  if (player.overseas && squadCounts(state, teamId).overseas >= state.rules.maxOverseas) return false;
  return maxBidFor(state, teamId) >= price;
}
/** Why this team cannot use a card on the current player, or '' when it can. */
export function rtmProblem(state, teamId) {
  const { lot } = state;
  if (!state.rules.rtm) return 'RTM cards are only in the Mega Auction';
  if (!lot || !state.teams[teamId]) return 'No player is up now';
  if (lot.rtm) return ERR_MESSAGES[ERR.RTM_OPEN];
  const player = state.players[lot.playerId];
  if (player.formerTeam !== teamId) return 'RTM works only for players of your old squad';
  const cards = rtmCards(state, teamId);
  if (!cards.total) return 'You have no RTM card left';
  if (!cards[player.capped ? 'capped' : 'uncapped']) return `Your RTM cards are only for ${player.capped ? 'uncapped' : 'capped'} players`;
  return canMatch(state, teamId, lot.currentBid ?? lot.basePrice) ? '' : 'Your purse or squad has no room for him';
}
/** During the bidding: play the card already now (or take it back). It counts when another team wins the player. */
export function planRtm(state, teamId, on) {
  if (state.status !== AUCTION_STATUS.RUNNING) return { ok: false, error: ERR.NOT_RUNNING };
  const message = rtmProblem(state, teamId);
  if (message) return { ok: false, error: ERR.RTM_TURN, message };
  state.lot.rtmPlan = Boolean(on);
  return { ok: true, planned: state.lot.rtmPlan };
}
/** The former team that may use a card on the current player now, or null. */
export function rtmTeam(state) {
  const { lot } = state;
  if (!state.rules.rtm || !lot?.highestBidder) return null;
  const former = state.players[lot.playerId].formerTeam;
  return former && former !== lot.highestBidder && canMatch(state, former, lot.currentBid) ? former : null;
}
/** The team that must decide now, or null. */
export const rtmActor = (state) => (state.lot?.rtm ? (state.lot.rtm.step === 'raise' ? state.lot.highestBidder : state.lot.rtm.teamId) : null);

function rtmStep(state, step, now, teamId = state.lot.rtm.teamId) {
  const { lot } = state;
  lot.rtm = { teamId, step };
  lot.endsAt = now + RTM_SEC * 1000;
  bump(state);
  return { ok: true, result: { type: 'rtm', step, teamId, bidderId: lot.highestBidder, playerId: lot.playerId, price: lot.currentBid, lotNumber: lot.number, at: now } };
}
/**
 * Rules of the 2025 mega auction: the former team says if it uses its card ('ask'), then the highest bidder may raise once to
 * any amount ('raise'), and the former team matches that amount or lets the player go ('match').
 * answer: { use: boolean } for 'ask' and 'match', { amount } for 'raise' (no amount: no raise). Returns { ok, result } like closeLot.
 */
export function answerRtm(state, teamId, { use, amount } = {}, now) {
  if (state.status !== AUCTION_STATUS.RUNNING) return { ok: false, error: ERR.NOT_RUNNING };
  const { lot } = state;
  if (!lot?.rtm || rtmActor(state) !== teamId) return { ok: false, error: ERR.RTM_TURN };
  if (now >= lot.endsAt) return { ok: false, error: ERR.TIME_UP };
  const former = lot.rtm.teamId;
  if (lot.rtm.step === 'ask') return use ? rtmStep(state, 'raise', now) : settle(state, lot.highestBidder, now);
  if (lot.rtm.step === 'match') return settle(state, use ? former : lot.highestBidder, now);
  if (!amount) return settle(state, former, now);
  if (!Number.isSafeInteger(amount)) return { ok: false, error: ERR.NOT_INTEGER };
  if (amount < minNextBid(state)) return { ok: false, error: ERR.TOO_LOW };
  if (amount > maxBidFor(state, teamId)) return { ok: false, error: ERR.BUDGET };
  lot.currentBid = amount;
  lot.bids.push({ teamId, amount, at: now, byUserId: null, isAI: state.teams[teamId].ownerType === 'ai', raise: true });
  // Too expensive for the former team: the card is of no use
  return canMatch(state, former, amount) ? rtmStep(state, 'match', now) : settle(state, lot.highestBidder, now);
}

/** Gives the player to the winner (or to nobody) and ends the lot. */
function settle(state, winner, now) {
  const { lot } = state;
  const player = state.players[lot.playerId];
  let result;
  if (winner) {
    const team = state.teams[winner];
    const card = winner !== lot.highestBidder && { rtm: true };
    if (team.purse < lot.currentBid) throw new Error('Invariant violated: purse below winning bid');
    team.purse -= lot.currentBid;
    team.squad.push({ playerId: player.id, price: lot.currentBid, lotNumber: lot.number, phase: lot.phase, ...card });
    player.status = 'sold';
    player.soldTo = team.id;
    player.soldPrice = lot.currentBid;
    const rec = { playerId: player.id, teamId: team.id, price: lot.currentBid, lotNumber: lot.number, phase: lot.phase, ...card };
    state.sold.push(rec);
    result = { type: 'sold', ...rec, bids: lot.bids.length };
  } else {
    player.status = 'unsold';
    const rec = { playerId: player.id, lotNumber: lot.number, phase: lot.phase, basePrice: lot.basePrice };
    state.unsold.push(rec);
    result = { type: 'unsold', ...rec };
  }
  result.at = now;
  state.lastResult = result;
  state.lot = null;
  state.nextLotAt = state.rules.hostPicks ? null : now + state.rules.intermissionSec * 1000;
  bump(state);
  return { ok: true, result };
}

export function pauseAuction(state, now) {
  if (state.status !== AUCTION_STATUS.RUNNING) return { ok: false, error: ERR.NOT_RUNNING };
  state.status = AUCTION_STATUS.PAUSED;
  state.pausedRemainingMs = state.lot ? Math.max(0, state.lot.endsAt - now) : null;
  state.pausedNextLotMs = state.nextLotAt ? Math.max(0, state.nextLotAt - now) : null;
  bump(state);
  return { ok: true };
}

export function resumeAuction(state, now) {
  if (state.status !== AUCTION_STATUS.PAUSED) return { ok: false, error: 'Auction is not paused' };
  state.status = AUCTION_STATUS.RUNNING;
  if (state.lot) {
    // Guarantee a fair window after resuming
    const remaining = Math.max(state.pausedRemainingMs ?? 0, 5000);
    state.lot.endsAt = now + remaining;
  } else if (state.rules.hostPicks) {
    state.nextLotAt = null;
  } else if (state.pausedNextLotMs !== null && state.pausedNextLotMs !== undefined) {
    state.nextLotAt = now + state.pausedNextLotMs;
  } else {
    state.nextLotAt = now;
  }
  state.pausedRemainingMs = null;
  state.pausedNextLotMs = null;
  bump(state);
  return { ok: true };
}

export function completeAuction(state, now, reason = 'Completed') {
  if (state.lot) {
    // return in-progress player to unsold without a sale
    state.players[state.lot.playerId].status = 'unsold';
    state.unsold.push({ playerId: state.lot.playerId, lotNumber: state.lot.number, phase: state.phase });
    state.lot = null;
  }
  for (const id of state.queue) {
    if (state.players[id].status === 'available') state.players[id].status = 'not-auctioned';
  }
  state.status = AUCTION_STATUS.COMPLETED;
  state.completedAt = now;
  state.completionReason = reason;
  state.nextLotAt = null;
  bump(state);
  return { type: 'completed', reason };
}

/** Host can move a specific available player to the front of the queue. */
export function nominatePlayer(state, playerId) {
  const idx = state.queue.indexOf(playerId);
  if (idx === -1) return { ok: false, error: 'Player is not waiting in the queue' };
  state.queue.splice(idx, 1);
  state.queue.unshift(playerId);
  bump(state);
  return { ok: true };
}

/** Host can bring a whole set (player.set) to the front of the queue. */
export function nominateSet(state, set) {
  const first = state.queue.filter((id) => state.players[id].set === set);
  if (!first.length) return { ok: false, error: 'No players left in this set' };
  state.queue = [...first, ...state.queue.filter((id) => state.players[id].set !== set)];
  bump(state);
  return { ok: true };
}

/** State safe to send to clients (players map excluded — sent once as a catalog). */
export function publicState(state, serverNow) {
  const { players, ...rest } = state;
  const playerStatus = {};
  for (const [id, p] of Object.entries(players)) playerStatus[id] = p.status;
  if (rest.lot) { rest.lot = { ...rest.lot }; delete rest.lot.rtmPlan; } // secret until the hammer falls
  return {
    ...rest,
    queueLength: state.queue.length,
    upcoming: state.queue.slice(0, 5),
    playerStatus,
    minNextBid: minNextBid(state),
    serverNow,
  };
}

