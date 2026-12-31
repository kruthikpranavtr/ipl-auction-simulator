/**
 * AI bidding engine — pure functions over engine state. No timers, no I/O.
 *
 * easy   : rating-driven valuation, heavy noise, conservative purse cap, ignores roles.
 * medium : role needs, budget-per-slot awareness, squad balancing.
 * hard   : medium + scarcity of remaining players, late-auction dynamics,
 *          competition-aware caps (never pays far beyond what any rival can/would pay).
 */
import { ROLES } from './constants.js';
import { eligibility, maxBidFor, minNextBid, squadCounts, seededRandom, rtmActor } from './engine.js';
import { getIncrement } from './rules.js';

const PROFILE = {
  easy: { noise: 0.2, purseCap: 0.12, conservative: 0.75, roleAware: false, strategic: false },
  medium: { noise: 0.12, purseCap: 0.2, conservative: 0.95, roleAware: true, strategic: false },
  hard: { noise: 0.06, purseCap: 0.22, conservative: 1.0, roleAware: true, strategic: true },
};

function noiseFactor(teamId, playerId, amplitude) {
  const r = seededRandom(`${teamId}:${playerId}`)();
  return 1 + (r * 2 - 1) * amplitude;
}

function remainingPlayers(state) {
  const ids = [...state.queue];
  if (state.lot) ids.push(state.lot.playerId);
  return ids.map((id) => state.players[id]);
}

const weight = (rating) => {
  const q = Math.min(1.2, Math.max(0, (rating - 55) / 35));
  return 0.3 + 3.2 * q * q;
};

function targetSlots(state, team) {
  const r = state.rules;
  const size = team.squad.length;
  const comfortable = Math.ceil((r.minSquad + r.maxSquad) / 2) - size;
  return Math.max(0, r.minSquad - size, Math.min(r.maxSquad - size, comfortable));
}

const marketCache = new WeakMap();
/**
 * Market model: money left in the auction is spread over the best remaining players that
 * teams still need, proportionally to a convex quality weight. Gives a "fair price per weight".
 */
function market(state) {
  const cached = marketCache.get(state);
  if (cached && cached.version === state.version) return cached;
  let slots = 0;
  let money = 0;
  for (const id of state.teamOrder) {
    const t = state.teams[id];
    slots += targetSlots(state, t);
    money += t.purse;
  }
  const remaining = remainingPlayers(state).sort((a, b) => b.rating - a.rating);
  const top = remaining.slice(0, Math.max(1, slots));
  const wsum = top.reduce((s, p) => s + weight(p.rating), 0) || 1;
  const m = { version: state.version, pricePerWeight: (money * 0.92) / wsum, perSlot: money / Math.max(1, slots) };
  marketCache.set(state, m);
  return m;
}

/** Valuation without competition awareness (used for own value and for modelling rivals). */
function baseValuation(state, teamId, player, difficulty, withNoise = true) {
  const prof = PROFILE[difficulty] || PROFILE.medium;
  const team = state.teams[teamId];
  const rules = state.rules;
  const counts = squadCounts(state, teamId);
  const size = team.squad.length;
  if (size >= rules.maxSquad) return 0;
  if (player.overseas && counts.overseas >= rules.maxOverseas) return 0;

  const slotsNeeded = Math.max(0, rules.minSquad - size);
  const mk = market(state);
  let value = mk.pricePerWeight * weight(player.rating);

  // Teams with more cash per open slot than the market average can afford to pay more.
  const ownSlots = prof.strategic ? rules.maxSquad - size : targetSlots(state, team);
  const richness = Math.min(1.8, Math.max(0.4, team.purse / Math.max(1, ownSlots) / Math.max(1, mk.perSlot)));
  // hard AI treats unspent purse as wasted and leans into its cash advantage
  value *= prof.strategic ? richness : Math.sqrt(richness);

  if (prof.roleAware) {
    const need = Math.max(0, (rules.roleMin[player.role] || 0) - counts[player.role]);
    if (need > 0) value *= Math.min(1.5, 1 + 0.15 * need);
    else if (counts[player.role] >= Math.max(2, (rules.roleMin[player.role] || 0) * 2)) value *= 0.55;
    if (slotsNeeded === 0 && player.rating < 75 && !prof.strategic) value *= 0.5; // squad met: only chase quality
  }

  if (prof.strategic) {
    const remaining = remainingPlayers(state);
    const need = Math.max(0, (rules.roleMin[player.role] || 0) - counts[player.role]);
    const sameRole = remaining.filter((p) => p.role === player.role && p.rating >= player.rating - 5).length;
    if (need > 0 && sameRole <= state.teamOrder.length) value *= 1.15; // scarce supply
    if (slotsNeeded > 0 && remaining.length < slotsNeeded * 3) value *= 1.25; // must fill squad
    // keep enough to buy the rest of the minimum squad at a realistic (not floor) price
    const softReserve = Math.max(0, slotsNeeded - 1) * Math.min(mk.perSlot * 0.35, state.minBasePrice * 4);
    value = Math.min(value, team.purse - softReserve);
    // avoid star bidding wars; hunt value in the deep middle of the pool instead
    if (player.rating >= 88) value *= 0.88;
    else if (player.rating >= 70) value *= 1.08;
  }

  value *= prof.conservative;
  if (withNoise) value *= noiseFactor(teamId, player.id, prof.noise);
  value = Math.min(value, team.purse * prof.purseCap);
  // A decent player is always worth at least their base price to a team that still needs players
  if (slotsNeeded > 0 && player.rating >= 60) value = Math.max(value, state.lot?.basePrice ?? player.basePrice);
  return Math.floor(Math.min(value, maxBidFor(state, teamId)));
}

/** Maximum price this AI team is willing to pay for the current player. */
export function aiValuation(state, teamId, difficulty) {
  if (!state.lot) return 0;
  const player = state.players[state.lot.playerId];
  let value = baseValuation(state, teamId, player, difficulty, true);
  const prof = PROFILE[difficulty] || PROFILE.medium;
  if (prof.strategic && value > 0) {
    // Competition-aware: don't bid far beyond the most any rival could and would pay.
    let rivalCeiling = 0;
    for (const rid of state.teamOrder) {
      if (rid === teamId) continue;
      if (!eligibility(state, rid).ok && state.lot.highestBidder !== rid) continue;
      const rival = state.teams[rid];
      const rivalValue =
        rival.ownerType === 'human' && !rival.autoPilot
          ? maxBidFor(state, rid) * 0.6 // humans are unpredictable: assume they may stretch
          : baseValuation(state, rid, player, rival.aiDifficulty || 'medium', false);
      rivalCeiling = Math.max(rivalCeiling, Math.min(rivalValue, maxBidFor(state, rid)));
    }
    const cap = Math.round(rivalCeiling * 1.15) + getIncrement(state.rules, rivalCeiling) * 2;
    value = Math.min(value, Math.max(cap, state.lot.basePrice));
  }
  return value;
}

export function aiTeams(state) {
  return state.teamOrder.filter((id) => {
    const t = state.teams[id];
    return t.ownerType === 'ai' || t.autoPilot;
  });
}

/**
 * Decide which AI team (if any) bids next and how much.
 * Returns { teamId, amount } or null.
 */
export function pickAiBid(state, rnd = Math.random) {
  if (!state.lot || state.lot.rtm || state.status !== 'running') return null;
  const next = minNextBid(state);
  const candidates = [];
  for (const id of aiTeams(state)) {
    if (state.lot.highestBidder === id) continue;
    if (!eligibility(state, id).ok) continue;
    const team = state.teams[id];
    const diff = team.ownerType === 'ai' ? team.aiDifficulty : 'medium';
    const value = aiValuation(state, id, diff);
    if (value >= next) {
      // easy AIs sometimes hesitate
      if (diff === 'easy' && rnd() < 0.3) continue;
      candidates.push({ teamId: id, value, weight: 0.2 + (value - next) / Math.max(next, 1) });
    }
  }
  if (!candidates.length) return null;
  const total = candidates.reduce((s, c) => s + c.weight, 0);
  let roll = rnd() * total;
  let chosen = candidates[candidates.length - 1];
  for (const c of candidates) {
    roll -= c.weight;
    if (roll <= 0) {
      chosen = c;
      break;
    }
  }
  return { teamId: chosen.teamId, amount: jumpAmount(state, next, chosen.value, candidates.length) };
}

/** Answer of the AI team whose turn it is in a right-to-match decision (for answerRtm). */
export function aiRtmAnswer(state, rnd = Math.random) {
  const id = rtmActor(state);
  const team = state.teams[id];
  const { currentBid, rtm } = state.lot;
  const value = aiValuation(state, id, team.ownerType === 'ai' ? team.aiDifficulty : 'medium');
  if (rtm.step !== 'raise') return { use: value * 1.1 >= currentBid }; // a player they know is worth a little more
  // One raise only: go near the own limit, so that matching hurts
  const next = minNextBid(state);
  const step = getIncrement(state.rules, next);
  const target = Math.min(value, Math.max(next, Math.round(currentBid * (1.1 + rnd() * 0.3))));
  const amount = next + Math.floor((target - next) / step) * step;
  return { amount: value >= next && amount <= maxBidFor(state, id) ? amount : 0 };
}

/**
 * When the price is far below what the AI (and rivals) will pay, AIs raise the paddle by several
 * increments at once, like real auctioneers taking jump bids. Keeps star lots moving.
 */
function jumpAmount(state, next, value, rivals) {
  const ratio = value / Math.max(next, 1);
  let steps = 0;
  if (rivals >= 2 && ratio >= 3) steps = 6;
  else if (rivals >= 2 && ratio >= 2) steps = 4;
  else if (ratio >= 1.5) steps = 2;
  else if (ratio >= 1.2) steps = 1;
  let amount = next;
  for (let i = 0; i < steps; i++) {
    const n = amount + getIncrement(state.rules, amount);
    if (n > value) break;
    amount = n;
  }
  return amount;
}

