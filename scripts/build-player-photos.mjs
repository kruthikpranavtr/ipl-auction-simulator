// Writes scripts/data/player-photos.json: the licensed photos found for the 2025 list
// (players-ipl2025.csv, see PLAYER_DATA_REPORT.md) for the same players in the 2027 squads.
// Run: node scripts/build-player-photos.mjs
import fs from 'node:fs';
import { parse } from 'csv-parse/sync';

const data = new URL('./data/', import.meta.url);
const read = (f) => parse(fs.readFileSync(new URL(f, data), 'utf8'), { columns: true, trim: true, bom: true });
// Same player, spelled differently in the 2025 list
const OLD_NAME = { 'Varun Chakravarthy': 'Varun Chakaravarthy', 'Vaibhav Sooryavanshi': 'Vaibhav Suryavanshi', 'T. Natarajan': 'T Natarajan' };

const old = new Map(read('players-ipl2025.csv').map((p) => [p.name, p]));
const photos = {};
for (const p of read('players-ipl2027.csv')) {
  const o = old.get(OLD_NAME[p.name] || p.name);
  if (!o?.photoUrl) continue;
  if (o.nationality !== p.nationality) { console.warn(`skipped ${p.name}: nationality differs`); continue; }
  photos[p.name] = { photoUrl: o.photoUrl, photoCredit: o.photoCredit, photoSourceUrl: o.photoSourceUrl };
}
fs.writeFileSync(new URL('player-photos.json', data), `${JSON.stringify(photos, null, 2)}\n`);
console.log(`${Object.keys(photos).length} photos`);
