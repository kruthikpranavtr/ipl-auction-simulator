import { z } from 'zod';
import { DEFAULT_TEAMS, createAuctionState, normalizeRules, AI_DIFFICULTIES } from '@ipl/shared';
import { Auction, Player, Team } from '../models/index.js';
import { badRequest, forbidden, notFound, isObjectId } from '../utils/http.js';

export const teamConfigSchema = z.object({
  name: z.string().trim().min(2).max(40),
  shortName: z.string().trim().min(2).max(5).transform((s) => s.toUpperCase()),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  ownerName: z.string().trim().max(40).optional(),
  aiDifficulty: z.enum(AI_DIFFICULTIES).optional(),
});

export const createAuctionSchema = z.object({
  name: z.string().trim().min(2).max(60),
  mode: z.enum(['solo', 'friends']).default('solo'),
  rules: z.record(z.any()).optional().default({}),
  teams: z.array(teamConfigSchema).min(2).max(10).optional(),
  aiDifficulty: z.enum(AI_DIFFICULTIES).default('medium'),
  userTeamIndex: z.number().int().min(0).max(9).default(0),
  playerIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).max(2000).optional(),
});

function resolveTeams(input, count, aiDifficulty) {
  const base = input?.length ? input : DEFAULT_TEAMS;
  const teams = [];
  for (let i = 0; i < count; i++) {
    const t = base[i] || DEFAULT_TEAMS[i];
    teams.push({
      name: t.name,
      shortName: t.shortName.toUpperCase(),
      color: t.color || DEFAULT_TEAMS[i].color,
      ownerName: t.ownerName,
      aiDifficulty: t.aiDifficulty || aiDifficulty,
    });
  }
  const names = new Set(teams.map((t) => t.name.toLowerCase()));
  if (names.size !== teams.length) throw badRequest('Team names must be unique');
  return teams;
}

/** Create the Auction document and its Team documents. Engine state is built when the auction starts. */
export async function createAuction(hostUser, input) {
  let rules;
  try {
    rules = normalizeRules(input.rules || {});
  } catch (e) {
    throw badRequest(e.message, 'INVALID_RULES');
  }
  const teamsCfg = resolveTeams(input.teams, rules.teamCount, input.aiDifficulty);
  if (input.mode === 'solo' && input.userTeamIndex >= teamsCfg.length) throw badRequest('Invalid team selection');

  const auction = await Auction.create({
    name: input.name,
    mode: input.mode,
    host: hostUser._id,
    participants: [hostUser._id],
    status: input.mode === 'friends' ? 'lobby' : 'ready',
    rules: { ...rules, playerIds: input.playerIds?.length ? input.playerIds : undefined },
    aiDifficulty: input.aiDifficulty,
  });
  const teamDocs = await Team.insertMany(
    teamsCfg.map((t, i) => {
      const isUser = input.mode === 'solo' && i === input.userTeamIndex;
      return {
        auction: auction._id,
        index: i,
        name: t.name,
        shortName: t.shortName,
        color: t.color,
        ownerType: isUser ? 'human' : 'ai',
        owner: isUser ? hostUser._id : null,
        ownerName: isUser ? hostUser.name : t.ownerName || `AI (${t.aiDifficulty})`,
        aiDifficulty: t.aiDifficulty,
        purse: rules.budget,
        initialPurse: rules.budget,
      };
    }),
  );
  return { auction, teams: teamDocs };
}

/** Build the authoritative engine state from DB teams + available players. */
export async function buildEngineState(auction) {
  const teams = await Team.find({ auction: auction._id }).sort({ index: 1 });
  const filter = { available: true };
  if (auction.rules.playerIds?.length) filter._id = { $in: auction.rules.playerIds };
  const players = await Player.find(filter).lean();
  if (players.length < 1) throw badRequest('No available players in the database. Import players first.', 'NO_PLAYERS');
  const { playerIds, ...rules } = auction.rules;
  return createAuctionState({
    rules,
    seed: auction._id.toString(),
    teams: teams.map((t) => ({
      id: t._id.toString(),
      name: t.name,
      shortName: t.shortName,
      color: t.color,
      ownerType: t.ownerType,
      ownerId: t.owner?.toString() || null,
      ownerName: t.ownerName,
      aiDifficulty: t.aiDifficulty,
    })),
    players: players.map((p) => ({
      id: p._id.toString(),
      name: p.name,
      role: p.role,
      nationality: p.nationality,
      basePrice: p.basePrice,
      rating: p.rating,
    })),
  });
}

export async function loadAuction(id) {
  if (!isObjectId(id)) throw notFound('Auction not found');
  const auction = await Auction.findById(id);
  if (!auction) throw notFound('Auction not found');
  return auction;
}

export function canView(auction, user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const uid = user._id.toString();
  return auction.host.toString() === uid || auction.participants.some((p) => p.toString() === uid);
}

export function assertHost(auction, user) {
  if (auction.host.toString() !== user._id.toString() && user.role !== 'admin') {
    throw forbidden('Only the host can control this auction');
  }
}

/** Player catalog for an auction (static details sent once to clients). */
export async function auctionCatalog(state) {
  const ids = Object.keys(state.players);
  const players = await Player.find({ _id: { $in: ids } })
    .select('name nationality role battingStyle bowlingStyle basePrice rating photoUrl photoCredit photoSourceUrl previousTeam lastPrice season isDemo stats')
    .lean();
  const out = {};
  for (const p of players) {
    const id = p._id.toString();
    out[id] = { ...p, id, _id: undefined, overseas: state.players[id].overseas, basePrice: state.players[id].basePrice };
  }
  return out;
}
