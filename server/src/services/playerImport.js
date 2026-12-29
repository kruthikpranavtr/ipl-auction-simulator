import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { ROLES } from '@ipl/shared';
import { Player } from '../models/index.js';

const ROLE_ALIASES = {
  BAT: 'BAT', BATTER: 'BAT', BATSMAN: 'BAT', BATTING: 'BAT',
  BOWL: 'BOWL', BOWLER: 'BOWL', BOWLING: 'BOWL',
  AR: 'AR', ALLROUNDER: 'AR', 'ALL-ROUNDER': 'AR', 'ALL ROUNDER': 'AR',
  WK: 'WK', WICKETKEEPER: 'WK', 'WICKET-KEEPER': 'WK', KEEPER: 'WK', 'WK-BATTER': 'WK',
};

const toBool = (v, dflt) => {
  if (v === undefined || v === null || v === '') return dflt;
  if (typeof v === 'boolean') return v;
  return ['true', '1', 'yes', 'y', 'available'].includes(String(v).trim().toLowerCase());
};
const optNum = z.preprocess((v) => (v === '' || v === null || v === undefined ? undefined : Number(v)), z.number().finite().optional());

// Images are loaded by every client, so only https URLs are accepted.
const httpsUrl = z.string().trim().url().max(500).refine((u) => /^https:\/\//i.test(u), 'Must be an https:// URL');

export const playerInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  nationality: z.string().trim().min(2).max(40),
  role: z.preprocess((v) => ROLE_ALIASES[String(v ?? '').trim().toUpperCase()] ?? v, z.enum(ROLES)),
  battingStyle: z.string().trim().max(40).optional().default(''),
  bowlingStyle: z.string().trim().max(40).optional().default(''),
  basePrice: z.preprocess((v) => Number(v), z.number().int().min(1).max(5000)),
  rating: z.preprocess((v) => Number(v), z.number().min(1).max(100)),
  photoUrl: httpsUrl.optional().or(z.literal('')).default(''),
  photoCredit: z.string().trim().max(120).optional().default(''),
  photoSourceUrl: httpsUrl.optional().or(z.literal('')).default(''),
  previousTeam: z.string().trim().max(40).optional().default(''),
  lastPrice: optNum,
  season: z.preprocess((v) => (v === undefined || v === null ? '' : String(v)), z.string().max(10)).default(''),
  available: z.preprocess((v) => toBool(v, true), z.boolean()).default(true),
  isDemo: z.preprocess((v) => toBool(v, true), z.boolean()).default(true),
  dataSource: z.string().trim().max(200).optional().default(''),
  stats: z
    .object({
      season: z.string().optional(),
      matches: optNum, runs: optNum, battingAverage: optNum, strikeRate: optNum,
      wickets: optNum, economy: optNum, bowlingAverage: optNum,
      source: z.string().max(200).optional(),
    })
    .optional(),
});

/** CSV columns may include flat stats_* columns (e.g. stats_runs, stats_source). */
export function parseCSV(text) {
  const rows = parse(text, { columns: true, skip_empty_lines: true, trim: true, bom: true });
  return rows.map((row) => {
    const out = {};
    const stats = {};
    for (const [k, v] of Object.entries(row)) {
      if (k.startsWith('stats_')) {
        if (v !== '') stats[k.slice(6)] = v;
      } else out[k] = v;
    }
    if (Object.keys(stats).length) out.stats = stats;
    return out;
  });
}

/**
 * Import rows (already parsed). Upserts by (name, season).
 * Returns { inserted, updated, errors: [{ row, message }] } — partial success is allowed.
 */
export async function importPlayers(rows, { dataSource = '' } = {}) {
  if (!Array.isArray(rows)) throw new Error('Expected an array of players');
  if (rows.length > 5000) throw new Error('Too many rows (max 5000 per import)');
  const errors = [];
  const ops = [];
  rows.forEach((raw, i) => {
    const r = playerInputSchema.safeParse(raw);
    if (!r.success) {
      const iss = r.error.issues[0];
      errors.push({ row: i + 1, name: raw?.name, message: `${iss.path.join('.')}: ${iss.message}` });
      return;
    }
    const doc = { ...r.data, dataSource: r.data.dataSource || dataSource };
    ops.push({ updateOne: { filter: { name: doc.name, season: doc.season }, update: { $set: doc }, upsert: true } });
  });
  let inserted = 0;
  let updated = 0;
  if (ops.length) {
    const res = await Player.bulkWrite(ops, { ordered: false });
    inserted = res.upsertedCount;
    updated = res.modifiedCount;
  }
  return { inserted, updated, unchanged: ops.length - inserted - updated, errors };
}
