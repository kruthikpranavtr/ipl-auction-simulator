import { z } from 'zod';
import { ROLES } from '@ipl/shared';
import { Player } from '../models/index.js';
import { badRequest, notFound, isObjectId } from '../utils/http.js';
import { importPlayers, parseCSV, playerInputSchema } from '../services/playerImport.js';

export const listQuerySchema = z.object({
  q: z.string().trim().max(60).optional(),
  role: z.enum(ROLES).optional(),
  nationality: z.string().trim().max(40).optional(),
  overseas: z.enum(['true', 'false']).optional(),
  available: z.enum(['true', 'false', 'all']).optional(),
  team: z.string().trim().max(10).optional(),
  minRating: z.coerce.number().min(0).max(100).optional(),
  sort: z.enum(['rating', '-rating', 'name', 'basePrice', '-basePrice']).default('-rating'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(48),
});

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function listPlayers(req, res) {
  const { q, role, nationality, overseas, available, team, minRating, sort, page, limit } = req.validQuery;
  const base = {};
  if (q) base.name = { $regex: escapeRegex(q), $options: 'i' };
  // Country and Indian/overseas combine (an overseas filter no longer overrides a chosen country).
  const nat = [];
  if (nationality) nat.push({ nationality });
  if (overseas === 'true') nat.push({ nationality: { $ne: 'India' } });
  if (overseas === 'false') nat.push({ nationality: 'India' });
  if (nat.length) base.$and = nat;
  if (available !== 'all') base.available = available === 'false' ? false : true;
  if (team) base.previousTeam = team.toUpperCase();
  if (minRating) base.rating = { $gte: minRating };
  const filter = role ? { ...base, role } : base;
  const sortSpec = { [sort.replace('-', '')]: sort.startsWith('-') ? -1 : 1, name: 1 };
  const [items, total, nationalities, byRole] = await Promise.all([
    Player.find(filter).sort(sortSpec).skip((page - 1) * limit).limit(limit).lean(),
    Player.countDocuments(filter),
    Player.distinct('nationality'),
    // Per-category counts for the other active filters (ignoring the role filter itself).
    Player.aggregate([{ $match: base }, { $group: { _id: '$role', n: { $sum: 1 } } }]),
  ]);
  const roleCounts = Object.fromEntries(ROLES.map((r) => [r, byRole.find((x) => x._id === r)?.n || 0]));
  res.json({ items: items.map(dto), total, page, pages: Math.ceil(total / limit), nationalities: nationalities.sort(), roleCounts });
}

export function dto(p) {
  const { _id, __v, ...rest } = p;
  return { id: _id.toString(), ...rest, overseas: p.nationality !== 'India' };
}

export async function getPlayer(req, res) {
  if (!isObjectId(req.params.id)) throw notFound('Player not found');
  const p = await Player.findById(req.params.id).lean();
  if (!p) throw notFound('Player not found');
  res.json({ player: dto(p) });
}

export async function createPlayer(req, res) {
  const p = await Player.create(req.body);
  res.status(201).json({ player: dto(p.toObject()) });
}

export const updateSchema = playerInputSchema.partial();

export async function updatePlayer(req, res) {
  if (!isObjectId(req.params.id)) throw notFound('Player not found');
  const p = await Player.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true, runValidators: true }).lean();
  if (!p) throw notFound('Player not found');
  res.json({ player: dto(p) });
}

export async function deletePlayer(req, res) {
  if (!isObjectId(req.params.id)) throw notFound('Player not found');
  const r = await Player.deleteOne({ _id: req.params.id });
  if (!r.deletedCount) throw notFound('Player not found');
  res.status(204).end();
}

export const importSchema = z.object({
  format: z.enum(['csv', 'json']),
  data: z.union([z.string().max(5_000_000), z.array(z.record(z.any())).max(5000)]),
  dataSource: z.string().trim().max(200).optional(),
});

export async function importHandler(req, res) {
  const { format, data, dataSource } = req.body;
  let rows;
  try {
    if (format === 'csv') rows = parseCSV(String(data));
    else rows = typeof data === 'string' ? JSON.parse(data) : data;
    if (!Array.isArray(rows)) rows = rows?.players;
  } catch (e) {
    throw badRequest(`Could not parse ${format.toUpperCase()}: ${e.message}`, 'PARSE_ERROR');
  }
  if (!Array.isArray(rows)) throw badRequest('Expected an array of players (or { players: [...] })');
  const result = await importPlayers(rows, { dataSource });
  res.json(result);
}
