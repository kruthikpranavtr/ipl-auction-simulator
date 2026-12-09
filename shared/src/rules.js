import { ROLES } from './constants.js';

/**
 * Configurable auction rules. These are simulator defaults, NOT official IPL regulations.
 * Money values are integer lakhs.
 */
export const DEFAULT_RULES = Object.freeze({
  teamCount: 10,
  budget: 10000, // ₹100 Cr
  minSquad: 11,
  maxSquad: 18,
  maxOverseas: 6,
  roleMin: { BAT: 3, BOWL: 3, AR: 2, WK: 1 },
  bidTimerSec: 15, // countdown when a player is presented
  bidResetSec: 10, // timer is topped up to at least this many seconds after a valid bid
  intermissionSec: 3, // pause after SOLD/UNSOLD before next lot
  basePriceMode: 'player', // 'player' = use each player's base price, 'flat' = use flatBasePrice
  flatBasePrice: 50,
  increments: [
    { upTo: 100, step: 5 }, // below ₹1 Cr: +5 L
    { upTo: 200, step: 10 }, // ₹1–2 Cr: +10 L
    { upTo: 500, step: 20 }, // ₹2–5 Cr: +20 L
    { upTo: null, step: 25 }, // above ₹5 Cr: +25 L
  ],
  playerOrder: 'sets', // 'sets' (marquee first, grouped by role) | 'random' | 'rating'
  poolSize: 0, // 0 = all available players
  reauctionUnsold: true,
  reauctionDiscountPct: 0, // optional base-price discount during re-auction
  aiTakeoverOnDisconnect: true,
  disconnectGraceSec: 30,
});

const clampInt = (v, min, max, dflt) => {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, n));
};

/** Validate + normalise user-provided rules. Throws Error with a readable message on invalid input. */
export function normalizeRules(input = {}) {
  const d = DEFAULT_RULES;
  const r = {
    teamCount: clampInt(input.teamCount, 2, 10, d.teamCount),
    budget: clampInt(input.budget, 500, 100000, d.budget),
    minSquad: clampInt(input.minSquad, 1, 30, d.minSquad),
    maxSquad: clampInt(input.maxSquad, 1, 30, d.maxSquad),
    maxOverseas: clampInt(input.maxOverseas, 0, 30, d.maxOverseas),
    roleMin: {},
    bidTimerSec: clampInt(input.bidTimerSec, 5, 120, d.bidTimerSec),
    bidResetSec: clampInt(input.bidResetSec, 3, 120, d.bidResetSec),
    intermissionSec: clampInt(input.intermissionSec, 1, 15, d.intermissionSec),
    basePriceMode: input.basePriceMode === 'flat' ? 'flat' : 'player',
    flatBasePrice: clampInt(input.flatBasePrice, 5, 5000, d.flatBasePrice),
    increments: d.increments.map((x) => ({ ...x })),
    playerOrder: ['sets', 'random', 'rating'].includes(input.playerOrder) ? input.playerOrder : d.playerOrder,
    poolSize: clampInt(input.poolSize, 0, 2000, d.poolSize),
    reauctionUnsold: input.reauctionUnsold === undefined ? d.reauctionUnsold : Boolean(input.reauctionUnsold),
    reauctionDiscountPct: clampInt(input.reauctionDiscountPct, 0, 90, d.reauctionDiscountPct),
    aiTakeoverOnDisconnect:
      input.aiTakeoverOnDisconnect === undefined ? d.aiTakeoverOnDisconnect : Boolean(input.aiTakeoverOnDisconnect),
    disconnectGraceSec: clampInt(input.disconnectGraceSec, 5, 600, d.disconnectGraceSec),
  };
  for (const role of ROLES) {
    r.roleMin[role] = clampInt(input.roleMin?.[role], 0, 15, d.roleMin[role]);
  }
  if (Array.isArray(input.increments) && input.increments.length) {
    const inc = input.increments.map((x) => ({
      upTo: x.upTo === null || x.upTo === undefined || x.upTo === '' ? null : clampInt(x.upTo, 1, 1000000, null),
      step: clampInt(x.step, 1, 10000, 5),
    }));
    inc.sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity));
    if (inc[inc.length - 1].upTo !== null) inc.push({ upTo: null, step: inc[inc.length - 1].step });
    r.increments = inc;
  }
  if (r.minSquad > r.maxSquad) throw new Error('Minimum squad size cannot exceed maximum squad size');
  const roleSum = ROLES.reduce((s, k) => s + r.roleMin[k], 0);
  if (roleSum > r.maxSquad) throw new Error('Role minimums add up to more than the maximum squad size');
  if (r.bidResetSec > r.bidTimerSec) r.bidResetSec = r.bidTimerSec;
  return r;
}

/** Increment that applies on top of the given current bid. */
export function getIncrement(rules, currentBid) {
  for (const slab of rules.increments) {
    if (slab.upTo === null || currentBid < slab.upTo) return slab.step;
  }
  return rules.increments[rules.increments.length - 1].step;
}
