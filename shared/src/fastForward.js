import { AUCTION_STATUS } from './constants.js';
import { ERR, answerRtm, closeLot, openNextLot, placeBid, rtmActor } from './engine.js';
import { aiRtmAnswer, aiTeams, pickAiBid } from './ai.js';

/**
 * Solo mode: the owner does not want this player. The other teams finish their bidding at once and the hammer falls.
 * `onBid` is called after every bid. Returns { ok, result } like closeLot.
 */
export function skipLot(state, now, { rnd = Math.random, onBid = () => {} } = {}) {
  if (state.status !== AUCTION_STATUS.RUNNING) return { ok: false, error: ERR.NOT_RUNNING };
  if (!state.lot) return { ok: false, error: ERR.NO_LOT };
  state.lot.endsAt = Math.max(state.lot.endsAt, now + 1000); // the clock must not reject these bids
  // An easy AI sometimes hesitates, so "nobody" counts only after a few tries
  for (let quiet = 0; quiet < 4;) {
    const pick = pickAiBid(state, rnd);
    const r = pick && placeBid(state, pick.teamId, pick.amount, now, { isAI: true });
    if (r?.ok) { quiet = 0; onBid(r.bid, state.lot); } else quiet += 1;
  }
  let closed = state.lot.rtm ? { ok: true, result: { type: 'rtm' } } : closeLot(state, now);
  while (state.lot) {
    if (!aiTeams(state).includes(rtmActor(state))) return closed; // an owner must decide about his card
    closed = answerRtm(state, rtmActor(state), aiRtmAnswer(state, rnd), now);
    if (!closed.ok) closed = closeLot(state, now);
  }
  state.nextLotAt = now + Math.min(1500, state.rules.intermissionSec * 1000);
  return closed;
}

/** The AI also bids for the owner, and every player that is left is sold at once. */
export function playOut(state, now, { rnd = Math.random, onBid, onLot = () => {}, onClosed = () => {} } = {}) {
  if (state.status !== AUCTION_STATUS.RUNNING) return { ok: false, error: ERR.NOT_RUNNING };
  for (const id of state.teamOrder) if (state.teams[id].ownerType === 'human') state.teams[id].autoPilot = true;
  while (state.status === AUCTION_STATUS.RUNNING) {
    if (state.lot) onClosed(skipLot(state, now, { rnd, onBid }).result);
    const next = openNextLot(state, now);
    if (next.type === 'lot') onLot(next.lot);
  }
  return { ok: true };
}
