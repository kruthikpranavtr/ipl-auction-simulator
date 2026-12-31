import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bowlingType, roleText, FORMATS, RETENTION, aiRetentions, closeLot, createAuctionState, nominateSet, normalizeRules, openNextLot, pauseAuction, playOut, priceRetentions, resumeAuction, startAuction } from '../src/index.js';

const file = (name) => fs.readFileSync(new URL(`../../scripts/data/${name}`, import.meta.url), 'utf8');
const [head, ...rows] = file('players-ipl2027.csv').trim().split(/\r?\n/).map((r) => r.split(','));
const capped = new Set(JSON.parse(file('capped-india.json')).names);
const players = rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]]))).map((p) => ({ ...p, id: p.name, basePrice: Number(p.basePrice), rating: Number(p.rating), lastPrice: Number(p.lastPrice), capped: p.nationality !== 'India' || capped.has(p.name) }));
const codes = [...new Set(players.map((p) => p.previousTeam))];
const c = (n, k = true) => Array.from({ length: n }, (_, i) => ({ id: `${k}${i}`, capped: k }));

test('retention prices: 18, 14, 11, 18, 14 crore, uncapped 4 crore', () => {
  assert.deepEqual(priceRetentions(c(5)).kept.map((k) => k.price), [1800, 1400, 1100, 1800, 1400]);
  assert.equal(priceRetentions([...c(5), ...c(1, false)]).cost, 7900);
  assert.equal(priceRetentions([...c(4), ...c(2, false)]).cost, 6900);
});
test('retention limits', () => {
  assert.ok(priceRetentions([]).ok);
  assert.ok(!priceRetentions(c(6)).ok);
  assert.ok(!priceRetentions(c(3, false)).ok);
  assert.ok(!priceRetentions([...c(5), ...c(2, false)]).ok);
  assert.ok(!priceRetentions([c(1)[0], c(1)[0]]).ok);
});
test('mega auction with AI retentions stays legal', () => {
  const teams = codes.map((code) => ({ id: code, name: code, shortName: code, ownerType: 'ai', retained: priceRetentions(aiRetentions(players.filter((p) => p.previousTeam === code))).kept }));
  for (const t of teams) { assert.ok(priceRetentions(t.retained.map((r) => r.player)).ok); assert.ok(t.retained.length >= 2 && t.retained.length <= RETENTION.max, `${t.id} ${t.retained.length}`); }
  const gone = new Set(teams.flatMap((t) => t.retained.map((r) => r.player.id)));
  const s = createAuctionState({ rules: normalizeRules(FORMATS.mega.rules), teams, players: players.filter((p) => !gone.has(p.id)) });
  assert.equal(s.queue.length, players.length - gone.size);
  startAuction(s, 0);
  playOut(s, 0);
  for (const code of codes) {
    const t = s.teams[code];
    assert.equal(t.purse + t.squad.reduce((sum, x) => sum + x.price, 0), 12000);
    assert.ok(t.purse >= 0 && t.squad.length >= 18 && t.squad.length <= 25, `${code} ${t.squad.length}`);
  }
});
test('a host who runs the auction brings in every player himself', () => {
  const teams = codes.map((code) => ({ id: code, name: code, shortName: code, ownerType: 'human' }));
  const s = createAuctionState({ rules: { ...normalizeRules(FORMATS.mega.rules), hostPicks: true }, teams, players });
  startAuction(s, 0);
  assert.equal(s.lot, null);
  assert.equal(s.nextLotAt, null);
  assert.ok(nominateSet(s, 'Spinners 1').ok);
  assert.ok(!nominateSet(s, 'Nobody').ok);
  assert.equal(s.queue.length, players.length);
  openNextLot(s, 0);
  assert.equal(s.players[s.lot.playerId].set, 'Spinners 1');
  closeLot(s, 20000);
  assert.equal(s.nextLotAt, null);
  pauseAuction(s, 20000);
  resumeAuction(s, 30000);
  assert.equal(s.nextLotAt, null);
  assert.equal(s.lot, null);
});
test('bowlers are named and sold by the way they bowl', () => {
  assert.equal(roleText({ role: 'BOWL', bowlingStyle: 'Left-arm wrist-spin' }), 'Spinner');
  assert.equal(roleText({ role: 'BOWL', bowlingStyle: 'Right-arm fast-medium' }), 'Fast bowler');
  assert.equal(roleText({ role: 'BOWL', bowlingStyle: 'Left-arm medium' }), 'Medium pacer');
  assert.equal(roleText({ role: 'AR', bowlingStyle: 'Legbreak googly' }), 'All-rounder (spin)');
  assert.equal(roleText({ role: 'BAT', bowlingStyle: 'Right-arm offbreak' }), 'Batter');
  for (const p of players.filter((x) => ['BOWL', 'AR'].includes(x.role))) assert.ok(bowlingType(p.bowlingStyle), `${p.name}: ${p.bowlingStyle}`);
  const s = createAuctionState({ rules: normalizeRules(FORMATS.mega.rules), teams: [{ id: 'a', name: 'a', shortName: 'A' }], players });
  for (const p of Object.values(s.players)) if (p.role === 'BOWL' && p.set !== 'Marquee') assert.match(p.set, p.bowls === 'spin' ? /^Spinners \d$/ : /^Fast bowlers \d$/);
});
