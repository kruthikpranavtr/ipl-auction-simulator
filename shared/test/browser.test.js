// Solo mode on the public page (client/src/lib/browserServer.js) uses this CSV without a CSV library
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the player list can be split at commas', () => {
  const text = fs.readFileSync(new URL('../../scripts/data/players-ipl2027.csv', import.meta.url), 'utf8');
  const [head, ...rows] = text.trim().split(/\r?\n/);
  assert.ok(!text.includes('"'));
  assert.ok(rows.length > 200);
  for (const row of rows) assert.equal(row.split(',').length, head.split(',').length, row);
});
