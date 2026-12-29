import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseCSV, playerInputSchema } from '../src/services/playerImport.js';
import { DATASET, needsSeed, SEASON } from '../src/scripts/seedLib.js';

const rows = parseCSV(fs.readFileSync(DATASET, 'utf8')).map((r) => playerInputSchema.parse(r));

test('dataset: the IPL 2027 squads are complete and legal', () => {
  assert.equal(rows.length, 249);
  assert.equal(new Set(rows.map((r) => r.name)).size, 249);
  const teams = Object.groupBy(rows, (r) => r.previousTeam);
  assert.equal(Object.keys(teams).length, 10);
  for (const [team, squad] of Object.entries(teams)) {
    assert.equal(squad.length, team === 'MI' ? 24 : 25, team);
    assert.ok(squad.filter((p) => p.nationality !== 'India').length <= 8, `${team} overseas`);
    assert.ok(squad.reduce((s, p) => s + p.lastPrice, 0) <= 13000, `${team} purse of 130 crore`);
    assert.ok(squad.some((p) => p.role === 'WK'), `${team} keeper`);
  }
});

test('dataset: known auction results', () => {
  const by = Object.fromEntries(rows.map((r) => [r.name, [r.previousTeam, r.basePrice, r.lastPrice]]));
  assert.deepEqual(by['Matheesha Pathirana'], ['MI', 200, 2800]);
  assert.deepEqual(by['Siddharth Joon'], ['LSG', 30, 1975]);
  assert.deepEqual(by['Nahid Rana'], ['RR', 200, 1500]);
  assert.equal(by['MS Dhoni'], undefined); // retired
  assert.ok(rows.every((r) => r.season === SEASON && r.rating >= 60 && r.rating <= 99));
});

test('seed runs for an empty or older bundled database only', async () => {
  const fake = (all, current, older) => ({ countDocuments: async (q) => (q.dataSource ? older : q.season ? current : all) });
  assert.equal(await needsSeed(fake(0, 0, 0)), true);
  assert.equal(await needsSeed(fake(167, 0, 167)), true);
  assert.equal(await needsSeed(fake(249, 249, 0)), false);
  assert.equal(await needsSeed(fake(50, 0, 0)), false); // an admin's own players are left alone
});
