import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FORMATS, createAuctionState, normalizeRules, playOut, startAuction } from '../src/index.js';

const file = (name) => fs.readFileSync(new URL(`../../scripts/data/${name}`, import.meta.url), 'utf8');
const [head, ...rows] = file('players-ipl2027.csv').trim().split(/\r?\n/).map((r) => r.split(','));
const players = rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]]))).map((p) => ({ ...p, id: p.name, basePrice: Number(p.basePrice), rating: Number(p.rating), lastPrice: Number(p.lastPrice) }));
const real = JSON.parse(file('auction-2027.json'));
const isSold = new Set(real.sold);
const codes = Object.keys(real.remaining);

test('2027 sold list: 68 known players for 223.25 crore', () => {
  assert.equal(isSold.size, 68);
  const sold = players.filter((p) => isSold.has(p.name));
  assert.equal(sold.length, 68);
  assert.equal(sold.reduce((s, p) => s + p.lastPrice, 0), 22325);
});

for (const difficulty of ['easy', 'medium', 'hard']) {
  test(`mini auction starts from the kept squads and stays legal (${difficulty})`, () => {
    const rules = normalizeRules(FORMATS.mini.rules);
    const teams = codes.map((code) => {
      const mine = players.filter((p) => p.previousTeam === code);
      const spent = mine.filter((p) => isSold.has(p.name)).reduce((s, p) => s + p.lastPrice, 0);
      return { id: code, name: code, shortName: code, ownerType: 'ai', aiDifficulty: difficulty, purse: real.remaining[code] + spent, retained: mine.filter((p) => !isSold.has(p.name)).map((p) => ({ player: p, price: p.lastPrice })) };
    });
    const s = createAuctionState({ rules, teams, players: players.filter((p) => isSold.has(p.name)) });
    assert.equal(s.queue.length, 68);
    assert.equal(Object.keys(s.players).length, 249);
    const before = Object.fromEntries(codes.map((c) => [c, s.teams[c].purse]));
    startAuction(s, 0);
    playOut(s, 0);
    assert.equal(s.status, 'completed');
    const owned = codes.flatMap((c) => s.teams[c].squad.map((x) => x.playerId));
    assert.equal(new Set(owned).size, owned.length);
    for (const c of codes) {
      const t = s.teams[c];
      const bought = t.squad.filter((x) => !x.retained).reduce((sum, x) => sum + x.price, 0);
      assert.equal(t.purse + bought, before[c]);
      assert.ok(t.purse >= 0 && t.squad.length <= 25, c);
      assert.ok(t.squad.filter((x) => s.players[x.playerId].overseas).length <= 8, c);
    }
    assert.ok(s.sold.length >= 60, `${s.sold.length} sold`);
  });
}

test('without kept players nothing changes', () => {
  const s = createAuctionState({ rules: normalizeRules({}), teams: [{ id: 'a', name: 'A', shortName: 'A' }], players: players.slice(0, 5) });
  assert.equal(s.teams.a.purse, 10000);
  assert.deepEqual(s.teams.a.squad, []);
});
