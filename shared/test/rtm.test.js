import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ERR, RTM_SEC, answerRtm, closeLot, createAuctionState, maxBidFor, normalizeRules, FORMATS, pauseAuction, placeBid, planRtm, playOut, publicState, resumeAuction, rtmCards, skipLot, startAuction } from '../src/index.js';

const P = (id, more = {}) => ({ id, name: id, role: 'BAT', nationality: 'India', basePrice: 200, rating: 85, capped: true, ...more });
/** Team A had the player X. kept: what A kept before the auction. */
function setup({ kept = [], x = {}, rtm = true, owner = 'human', filler = 60 } = {}) {
  const s = createAuctionState({
    rules: { ...normalizeRules({ ...FORMATS.mega.rules, playerOrder: 'random' }), rtm },
    teams: ['A', 'B', 'C'].map((id) => ({ id, name: id, shortName: id, ownerType: owner, retained: id === 'A' ? kept.map((p) => ({ player: p, price: 400 })) : [] })),
    players: [P('X', { formerTeam: 'A', ...x }), ...Array.from({ length: filler }, (_, i) => P(`f${i}`, { rating: 60 + (i % 20), role: ['BAT', 'BOWL', 'AR', 'WK'][i % 4], basePrice: 30, formerTeam: ['A', 'B', 'C'][i % 3] }))],
  });
  s.queue = ['X', ...s.queue.filter((q) => q !== 'X')];
  startAuction(s, 0);
  return s;
}
const won = (s, by = 'B', price = 200) => { assert.ok(placeBid(s, by, price, 1).ok); return closeLot(s, 20000).result; };
const capped = (n) => Array.from({ length: n }, (_, i) => P(`k${i}`));
const uncapped = (n) => Array.from({ length: n }, (_, i) => P(`u${i}`, { capped: false }));

test('card used, no raise: the former team gets him for the same price', () => {
  const s = setup();
  const r = won(s);
  assert.deepEqual([r.type, r.step, r.teamId, r.bidderId], ['rtm', 'ask', 'A', 'B']);
  assert.equal(answerRtm(s, 'A', { use: true }, 21000).result.step, 'raise');
  const end = answerRtm(s, 'B', { amount: 0 }, 22000).result;
  assert.deepEqual([end.type, end.teamId, end.price, end.rtm], ['sold', 'A', 200, true]);
  assert.equal(s.teams.A.purse, 11800);
  assert.equal(s.teams.B.purse, 12000);
  assert.equal(rtmCards(s, 'A').total, 5);
});
test('raise and match, raise and let go', () => {
  for (const use of [true, false]) {
    const s = setup();
    won(s);
    answerRtm(s, 'A', { use: true }, 21000);
    assert.equal(answerRtm(s, 'B', { amount: 210 }, 22000).error, ERR.TOO_LOW);
    assert.equal(answerRtm(s, 'B', { amount: 99999 }, 22000).error, ERR.BUDGET);
    assert.equal(answerRtm(s, 'B', { amount: 5000 }, 22000).result.step, 'match');
    const end = answerRtm(s, 'A', { use }, 23000).result;
    assert.deepEqual([end.teamId, end.price, Boolean(end.rtm)], [use ? 'A' : 'B', 5000, use]);
    assert.equal(rtmCards(s, 'A').total, use ? 5 : 6);
  }
});
test('no answer in time: no card, no raise, no match', () => {
  let s = setup(); won(s);
  assert.equal(closeLot(s, 40000).result.teamId, 'B');
  s = setup(); won(s); answerRtm(s, 'A', { use: true }, 21000);
  assert.equal(closeLot(s, 40000).result.teamId, 'A');
  s = setup(); won(s); answerRtm(s, 'A', { use: true }, 21000); answerRtm(s, 'B', { amount: 500 }, 22000);
  assert.equal(closeLot(s, 40000).result.teamId, 'B');
});
test('only the team whose turn it is may answer, and nobody can bid', () => {
  const s = setup();
  won(s);
  for (const t of ['B', 'C', 'nobody']) assert.equal(answerRtm(s, t, { use: true }, 21000).error, ERR.RTM_TURN);
  assert.equal(placeBid(s, 'C', 300, 21000).error, ERR.RTM_OPEN);
  assert.equal(answerRtm(s, 'A', { use: true }, 20000 + RTM_SEC * 1000).error, ERR.TIME_UP);
  pauseAuction(s, 21000);
  assert.equal(answerRtm(s, 'A', { use: true }, 21500).error, ERR.NOT_RUNNING);
  resumeAuction(s, 90000);
  assert.ok(answerRtm(s, 'A', { use: true }, 90500).ok);
});
test('nobody is asked when no card can be used', () => {
  assert.equal(won(setup({ kept: capped(5) })).type, 'sold'); // the sixth place is for an uncapped player
  assert.equal(won(setup({ kept: capped(5), x: { capped: false } })).type, 'rtm');
  assert.equal(won(setup({ kept: uncapped(2), x: { capped: false } })).type, 'sold');
  assert.equal(won(setup({ kept: [...capped(4), ...uncapped(2)] })).type, 'sold');
  assert.equal(won(setup(), 'A').type, 'sold'); // he won his player himself
  assert.equal(won(setup({ rtm: false })).type, 'sold');
  const poor = setup();
  poor.teams.A.purse = 600;
  assert.ok(maxBidFor(poor, 'A') < 200);
  assert.equal(won(poor).type, 'sold');
  const unsold = setup();
  assert.equal(closeLot(unsold, 20000).result.type, 'unsold');
});
test('a raise the former team cannot pay ends it at once', () => {
  const s = setup();
  s.teams.A.purse = 1000;
  won(s);
  answerRtm(s, 'A', { use: true }, 21000);
  const end = answerRtm(s, 'B', { amount: 3000 }, 22000).result;
  assert.deepEqual([end.type, end.teamId, end.price], ['sold', 'B', 3000]);
});
test('skipping a player still asks the owner about his card', () => {
  const s = setup();
  for (const t of ['B', 'C']) Object.assign(s.teams[t], { ownerType: 'ai', aiDifficulty: 'medium' });
  const r = skipLot(s, 1);
  assert.deepEqual([r.result.type, r.result.teamId], ['rtm', 'A']);
  assert.ok(s.lot);
});
test('AI teams use cards, and no team ever breaks a limit', () => {
  let used = 0;
  for (let i = 0; i < 6; i++) {
    const s = setup({ owner: 'ai', kept: capped(i % 5) });
    playOut(s, 0);
    assert.equal(s.lot, null);
    for (const t of Object.values(s.teams)) {
      const group = t.squad.filter((x) => x.retained || x.rtm);
      assert.ok(group.length <= 6 && group.filter((x) => s.players[x.playerId].capped).length <= 5);
      assert.equal(t.purse + t.squad.reduce((n, x) => n + x.price, 0), 12000);
      assert.ok(t.squad.length <= 25);
      used += t.squad.filter((x) => x.rtm).length;
    }
  }
  assert.ok(used > 0);
});

test('card played during the bidding: no question after the hammer', () => {
  const s = setup();
  assert.ok(planRtm(s, 'A', true).ok);
  assert.equal(publicState(s, 0).lot.rtmPlan, undefined); // the others must not know
  const r = won(s);
  assert.deepEqual([r.type, r.step, r.teamId], ['rtm', 'raise', 'A']);
  assert.equal(answerRtm(s, 'B', {}, 21000).result.teamId, 'A');
  const t = setup();
  planRtm(t, 'A', true); planRtm(t, 'A', false);
  assert.equal(won(t).step, 'ask');
  const own = setup();
  planRtm(own, 'A', true);
  assert.equal(won(own, 'A').type, 'sold');
  assert.equal(rtmCards(own, 'A').total, 6); // he won the player by bidding, so the card is still there
});
test('a card cannot be played early for the wrong player or without a card', () => {
  assert.match(planRtm(setup(), 'B', true).message, /old squad/);
  assert.match(planRtm(setup({ kept: capped(5) }), 'A', true).message, /only for uncapped/);
  assert.match(planRtm(setup({ rtm: false }), 'A', true).message, /Mega Auction/);
  assert.equal(planRtm(setup(), 'nobody', true).ok, false);
});
