import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { Player, User } from '../models/index.js';
import { importPlayers, parseCSV } from '../services/playerImport.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATASET = path.resolve(here, '../../../scripts/data/players-ipl2027.csv');
const PHOTOS = path.resolve(here, '../../../scripts/data/player-photos.json'); // licensed photos by player name
export const SEASON = '2027';
export const DATA_SOURCE =
  'IPL 2027 squads after the 16 December 2026 auction, from iplt20.com and Wikipedia. The 2027 price is real. Ratings are SIMULATOR values, not official. No statistics included.';

/** True for an empty database, and for one that still has only an older squad list that we bundled. */
export async function needsSeed(model = Player) {
  if ((await model.countDocuments({})) === 0) return true;
  if ((await model.countDocuments({ season: SEASON })) > 0) return false;
  return (await model.countDocuments({ season: { $lt: SEASON }, dataSource: /^IPL \d{4} squad/ })) > 0;
}

export async function ensureSeed({ onlyIfEmpty = false, log = !config.isTest } = {}) {
  if (!onlyIfEmpty || (await needsSeed())) {
    if (fs.existsSync(DATASET)) {
      const photos = JSON.parse(fs.readFileSync(PHOTOS, 'utf8'));
      const rows = parseCSV(fs.readFileSync(DATASET, 'utf8')).map((r) => ({ ...r, ...photos[r.name] }));
      const r = await importPlayers(rows, { dataSource: DATA_SOURCE });
      if (log) console.log(`[seed] players: ${r.inserted} inserted, ${r.updated} updated, ${r.errors.length} errors`);
      if (r.errors.length && log) console.warn(r.errors.slice(0, 5));
      // Older bundled lists stay for past auctions, but no longer enter new ones
      await Player.updateMany({ season: { $lt: SEASON }, dataSource: /^IPL \d{4} squad/ }, { $set: { available: false } });
    }
  }
  // No accounts or passwords are created here: users sign up with Firebase Authentication.
  // An existing user with ADMIN_EMAIL is promoted; new ones are promoted on their first verified sign-in.
  if (config.adminEmail) {
    const r = await User.updateOne({ email: config.adminEmail, role: { $ne: 'admin' } }, { $set: { role: 'admin' } });
    if (r.modifiedCount && log) console.log(`[seed] promoted ${config.adminEmail} to admin`);
  }
}
