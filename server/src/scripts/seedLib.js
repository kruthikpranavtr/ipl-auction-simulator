import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { Player, User } from '../models/index.js';
import { importPlayers, parseCSV } from '../services/playerImport.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATASET = path.resolve(here, '../../../scripts/data/players-ipl2025.csv');
export const DATA_SOURCE =
  'IPL 2025 squad membership compiled from public squad lists. Ratings and base prices are SIMULATOR DEMO values, not official. No statistics included.';

export async function ensureSeed({ onlyIfEmpty = false, log = !config.isTest } = {}) {
  if (!onlyIfEmpty || (await Player.countDocuments({})) === 0) {
    if (fs.existsSync(DATASET)) {
      const rows = parseCSV(fs.readFileSync(DATASET, 'utf8'));
      const r = await importPlayers(rows, { dataSource: DATA_SOURCE });
      if (log) console.log(`[seed] players: ${r.inserted} inserted, ${r.updated} updated, ${r.errors.length} errors`);
      if (r.errors.length && log) console.warn(r.errors.slice(0, 5));
    }
  }
  // No accounts or passwords are created here: users sign up with Firebase Authentication.
  // An existing user with ADMIN_EMAIL is promoted; new ones are promoted on their first verified sign-in.
  if (config.adminEmail) {
    const r = await User.updateOne({ email: config.adminEmail, role: { $ne: 'admin' } }, { $set: { role: 'admin' } });
    if (r.modifiedCount && log) console.log(`[seed] promoted ${config.adminEmail} to admin`);
  }
}
