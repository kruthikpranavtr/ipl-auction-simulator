import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeRules, createAuctionState, startAuction, placeBid, closeLot, openNextLot, pauseAuction,
  resumeAuction, minNextBid, maxBidFor, ERR, pickAiBid, computeResults, formatMoney, getIncrement, skipLot, playOut,
} from '../src/index.js';

const T0 = 1_000_000;
function mkPlayers(n, over = {}) {
  const roles = ['BAT', 'BOWL', 'AR', 'WK'];
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, name: `Player ${i}`, role: roles[i % 4], nationality: i % 5 === 0 ? 'Australia' : 'India',
    basePrice: 50, rating: 60 + (i % 35), ...over,
  }));
}
function mkTeams(n, ownerType = 'ai') {
  return Array.from({ length: n }, (_, i) => ({ id: `t${i}`, name: `Team ${i}`, shortName: `T${i}`, ownerType, aiDifficulty: ['easy', 'medium', 'hard'][i % 3] }));
}
function mkState(rulesIn = {}, nPlayers = 20, nTeams = 3) {
  const rules = normalizeRules({ playerOrder: 'rating', ...rulesIn });
  return createAuctionState({ rules, teams: mkTeams(nTeams), players: mkPlayers(nPlayers) });
}

test('money formatting uses integer lakhs', () => {
  assert.equal(formatMoney(10000), '₹100 Cr');
  assert.equal(formatMoney(250), '₹2.5 Cr');
  assert.equal(formatMoney(75), '₹75 L');
});

test('rules validation rejects impossible squads', () => {
  assert.throws(() => normalizeRules({ minSquad: 20, maxSquad: 10 }));
  assert.throws(() => normalizeRules({ maxSquad: 5, roleMin: { BAT: 3, BOWL: 3, AR: 0, WK: 0 } }));
  const r = normalizeRules({ budget: 'abc' });
  assert.equal(r.budget, 10000);
});

test('increments follow slabs', () => {
  const r = normalizeRules({});
  assert.equal(getIncrement(r, 50), 5);
  assert.equal(getIncrement(r, 150), 10);
  assert.equal(getIncrement(r, 300), 20);
  assert.equal(getIncrement(r, 900), 25);
});

test('valid bids update highest bid, bidder and reset timer', () => {
  const s = mkState();
  startAuction(s, T0);
  assert.equal(s.status, 'running');
  assert.equal(minNextBid(s), 50);
  const r1 = placeBid(s, 't0', 50, T0 + 1000);
  assert.ok(r1.ok);
  assert.equal(s.lot.currentBid, 50);
  assert.equal(s.lot.highestBidder, 't0');
  assert.equal(minNextBid(s), 55);
  const r2 = placeBid(s, 't1', 55, T0 + 14000);
  assert.ok(r2.ok);
  assert.equal(s.lot.endsAt, T0 + 14000 + s.rules.bidResetSec * 1000);
});

test('invalid bids are rejected', () => {
  const s = mkState();
  assert.equal(placeBid(s, 't0', 50, T0).error, ERR.NOT_RUNNING);
  startAuction(s, T0);
  assert.equal(placeBid(s, 'nope', 50, T0).error, ERR.UNKNOWN_TEAM);
  assert.equal(placeBid(s, 't0', 40, T0).error, ERR.TOO_LOW);
  assert.equal(placeBid(s, 't0', 50.5, T0).error, ERR.NOT_INTEGER);
  assert.equal(placeBid(s, 't0', -5, T0).error, ERR.NOT_INTEGER);
  assert.ok(placeBid(s, 't0', 50, T0).ok);
  assert.equal(placeBid(s, 't0', 55, T0).error, ERR.ALREADY_HIGHEST);
  assert.equal(placeBid(s, 't1', 55, s.lot.endsAt).error, ERR.TIME_UP);
  assert.equal(placeBid(s, 't1', 999999, T0).error, ERR.JUMP_TOO_HIGH);
});

test('simultaneous identical bids: only the first is accepted', () => {
  const s = mkState();
  startAuction(s, T0);
  const a = placeBid(s, 't0', 50, T0 + 10);
  const b = placeBid(s, 't1', 50, T0 + 10);
  assert.ok(a.ok);
  assert.equal(b.error, ERR.TOO_LOW);
});

test('budget validation keeps reserve for minimum squad', () => {
  const s = mkState({ budget: 1000, minSquad: 18, maxSquad: 20, roleMin: { BAT: 0, BOWL: 0, AR: 0, WK: 0 } });
  startAuction(s, T0);
  // reserve = (18 - 1) * 50 = 850 -> max bid 150
  assert.equal(maxBidFor(s, 't0'), 150);
  assert.ok(placeBid(s, 't0', 150, T0).ok);
  assert.equal(placeBid(s, 't1', 160, T0).error, ERR.BUDGET);
});

test('sold player deducts purse and joins the right squad; unsold when no bids', () => {
  const s = mkState();
  startAuction(s, T0);
  const pid = s.lot.playerId;
  placeBid(s, 't2', 50, T0);
  placeBid(s, 't1', 55, T0 + 1);
  const { result } = closeLot(s, T0 + 20000);
  assert.equal(result.type, 'sold');
  assert.equal(result.teamId, 't1');
  assert.equal(s.teams.t1.purse, s.rules.budget - 55);
  assert.equal(s.teams.t2.purse, s.rules.budget);
  assert.deepEqual(s.teams.t1.squad.map((x) => x.playerId), [pid]);
  assert.equal(s.players[pid].status, 'sold');
  openNextLot(s, T0 + 30000);
  const pid2 = s.lot.playerId;
  const r2 = closeLot(s, T0 + 50000).result;
  assert.equal(r2.type, 'unsold');
  assert.equal(s.players[pid2].status, 'unsold');
});

test('squad full and overseas limits enforced', () => {
  const rules = normalizeRules({ playerOrder: 'rating', minSquad: 1, maxSquad: 1, maxOverseas: 0, roleMin: { BAT: 0, BOWL: 0, AR: 0, WK: 0 } });
  const s = createAuctionState({ rules, teams: mkTeams(2), players: [
    { id: 'a', name: 'A', role: 'BAT', nationality: 'India', basePrice: 50, rating: 90 },
    { id: 'b', name: 'B', role: 'BAT', nationality: 'India', basePrice: 50, rating: 80 },
    { id: 'c', name: 'C', role: 'BAT', nationality: 'England', basePrice: 50, rating: 70 },
  ] });
  startAuction(s, T0);
  placeBid(s, 't0', 50, T0);
  closeLot(s, T0 + 1);
  openNextLot(s, T0 + 2);
  assert.equal(placeBid(s, 't0', 50, T0 + 3).error, ERR.SQUAD_FULL);
  closeLot(s, T0 + 4);
  openNextLot(s, T0 + 5);
  assert.equal(placeBid(s, 't1', 50, T0 + 6).error, ERR.OVERSEAS_FULL);
});

test('pause and resume preserve the countdown', () => {
  const s = mkState();
  startAuction(s, T0);
  pauseAuction(s, T0 + 5000);
  assert.equal(s.status, 'paused');
  assert.equal(placeBid(s, 't0', 50, T0 + 6000).error, ERR.NOT_RUNNING);
  resumeAuction(s, T0 + 100000);
  assert.equal(s.lot.endsAt, T0 + 100000 + 10000);
});

test('re-auction of unsold players then completion; no bids after completion', () => {
  const s = mkState({ reauctionUnsold: true }, 3, 2);
  startAuction(s, T0);
  let t = T0;
  for (let i = 0; i < 3; i++) { closeLot(s, (t += 100)); openNextLot(s, (t += 100)); }
  assert.equal(s.phase, 'reauction');
  assert.ok(s.lot);
  for (let i = 0; i < 3; i++) { closeLot(s, (t += 100)); openNextLot(s, (t += 100)); }
  assert.equal(s.status, 'completed');
  assert.equal(placeBid(s, 't0', 50, t).error, ERR.NOT_RUNNING);
});

test('full AI-only simulation: no team exceeds budget, no duplicate purchases, results computed', () => {
  const rules = normalizeRules({ playerOrder: 'sets', minSquad: 11, maxSquad: 15 });
  const players = mkPlayers(160).map((p, i) => ({ ...p, basePrice: [200, 150, 100, 75, 50, 30][i % 6] }));
  const s = createAuctionState({ rules, teams: mkTeams(10), players });
  let t = T0;
  startAuction(s, t);
  let rnd = 0.42; const rng = () => (rnd = (rnd * 9301 + 49297) % 233280 / 233280);
  let guard = 0;
  while (s.status === 'running' && guard++ < 100000) {
    if (s.lot) {
      const pick = pickAiBid(s, rng);
      if (pick) { const r = placeBid(s, pick.teamId, pick.amount, (t += 500), { isAI: true }); assert.ok(r.ok, r.error); }
      else closeLot(s, (t = s.lot.endsAt));
    } else openNextLot(s, (t += 3000));
  }
  assert.equal(s.status, 'completed');
  const seen = new Set();
  for (const id of s.teamOrder) {
    const team = s.teams[id];
    assert.ok(team.purse >= 0, 'purse negative');
    assert.ok(team.squad.length <= rules.maxSquad);
    const spent = team.squad.reduce((a, x) => a + x.price, 0);
    assert.equal(team.purse + spent, rules.budget);
    for (const x of team.squad) { assert.ok(!seen.has(x.playerId), 'duplicate purchase'); seen.add(x.playerId); }
  }
  const res = computeResults(s);
  assert.equal(res.rankings.length, 10);
  assert.ok(res.playersSold > 50, `only ${res.playersSold} sold`);
  assert.ok(res.highestPriced.price >= res.lowestPriced.price);
});

test('skip: the other teams finish the bidding, the owner who skipped does not bid', () => {
  const teams = mkTeams(4);
  teams[0].ownerType = 'human';
  const s = createAuctionState({ rules: normalizeRules({ playerOrder: 'rating' }), teams, players: mkPlayers(60) });
  assert.equal(skipLot(s, T0).ok, false);
  startAuction(s, T0);
  const bids = [];
  const { ok, result } = skipLot(s, T0 + 100, { onBid: (b) => bids.push(b) });
  assert.ok(ok && result.type === 'sold');
  assert.equal(bids.length, result.bids);
  assert.ok(bids.every((b) => b.teamId !== 't0'));
  assert.equal(s.lot, null);
  // a player the owner leads can still be won
  openNextLot(s, T0 + 5000);
  placeBid(s, 't0', s.lot.basePrice * 1 + 0, T0 + 5001);
  assert.equal(pauseAuction(s, T0 + 5002).ok, true);
  assert.equal(skipLot(s, T0 + 5003).ok, false);
});

test('finish with AI: the auction ends, every squad and purse is valid', () => {
  const teams = mkTeams(8);
  teams[3].ownerType = 'human';
  const rules = normalizeRules({ playerOrder: 'sets' });
  const s = createAuctionState({ rules, teams, players: mkPlayers(130) });
  startAuction(s, T0);
  const lots = [];
  assert.ok(playOut(s, T0 + 100, { onClosed: (r) => lots.push(r) }).ok);
  assert.equal(s.status, 'completed');
  assert.equal(lots.filter((r) => r.type === 'sold').length, s.sold.length);
  assert.ok(s.teams.t3.squad.length >= rules.minSquad, `${s.teams.t3.squad.length} players`);
  for (const t of Object.values(s.teams)) assert.ok(t.purse >= 0 && t.squad.length <= rules.maxSquad);
});
