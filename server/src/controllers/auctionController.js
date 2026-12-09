import { z } from 'zod';
import { computeResults, computeTeamStats, ERR_MESSAGES } from '@ipl/shared';
import { Auction, AuctionEvent, Bid, GameResult, Team } from '../models/index.js';
import { auctionManager } from '../services/auctionManager.js';
import { assertHost, auctionCatalog, canView, createAuction, loadAuction } from '../services/auctionService.js';
import { badRequest, conflict, forbidden } from '../utils/http.js';

export async function create(req, res) {
  if (req.body.mode === 'friends') throw badRequest('Use POST /api/rooms to create a multiplayer auction');
  const { auction } = await createAuction(req.user, req.body);
  res.status(201).json({ auction: { id: auction._id.toString(), name: auction.name, mode: auction.mode, status: auction.status } });
}

export async function listMine(req, res) {
  const uid = req.user._id;
  const auctions = await Auction.find({ $or: [{ host: uid }, { participants: uid }] })
    .sort({ updatedAt: -1 })
    .limit(50)
    .select('name mode status roomCode host createdAt completedAt startedAt')
    .lean();
  const results = await GameResult.find({ auction: { $in: auctions.map((a) => a._id) } }).select('auction winnerName').lean();
  const winners = Object.fromEntries(results.map((r) => [r.auction.toString(), r.winnerName]));
  res.json({ items: auctions.map((a) => ({ id: a._id.toString(), ...a, _id: undefined, winnerName: winners[a._id.toString()] || null, isHost: a.host.toString() === uid.toString() })) });
}

export async function getOne(req, res) {
  const auction = await loadAuction(req.params.id);
  if (!canView(auction, req.user)) throw forbidden('You are not part of this auction');
  const rt = await auctionManager.get(auction._id);
  const teams = await Team.find({ auction: auction._id }).sort({ index: 1 }).lean();
  const myTeam = teams.find((t) => t.owner?.toString() === req.user._id.toString());
  res.json({
    auction: { id: auction._id.toString(), name: auction.name, mode: auction.mode, status: auction.status, rules: auction.rules, roomCode: auction.roomCode, hostId: auction.host.toString() },
    myTeamId: myTeam?._id.toString() || null,
    isHost: auction.host.toString() === req.user._id.toString(),
    state: rt ? rt.snapshot() : null,
    catalog: rt ? await auctionCatalog(rt.state) : null,
  });
}

async function hostRuntime(req) {
  const auction = await loadAuction(req.params.id);
  assertHost(auction, req.user);
  return { auction, rt: await auctionManager.get(auction._id) };
}

const send = (res, r) => {
  if (!r.ok) throw conflict(r.message || ERR_MESSAGES[r.error] || r.error, r.error);
  res.json({ ok: true });
};

export async function start(req, res) {
  const auction = await loadAuction(req.params.id);
  assertHost(auction, req.user);
  if (auction.status === 'lobby') throw conflict('Start multiplayer auctions from the room lobby');
  const { result } = await auctionManager.start(auction);
  send(res, result);
}

export async function pause(req, res) {
  const { rt } = await hostRuntime(req);
  if (!rt) throw conflict('Auction has not started');
  send(res, rt.pause());
}

export async function resume(req, res) {
  const { rt } = await hostRuntime(req);
  if (!rt) throw conflict('Auction has not started');
  send(res, rt.resume());
}

export async function end(req, res) {
  const { rt } = await hostRuntime(req);
  if (!rt) throw conflict('Auction has not started');
  send(res, rt.end());
}

export const nominateSchema = z.object({ playerId: z.string().regex(/^[a-f0-9]{24}$/i) });
export async function nominate(req, res) {
  const { rt } = await hostRuntime(req);
  if (!rt) throw conflict('Auction has not started');
  send(res, rt.nominate(req.body.playerId));
}

export const bidSchema = z.object({ amount: z.number().int().positive() });
export async function bid(req, res) {
  const auction = await loadAuction(req.params.id);
  if (!canView(auction, req.user)) throw forbidden('You are not part of this auction');
  const rt = await auctionManager.get(auction._id);
  if (!rt) throw conflict('Auction has not started');
  const r = rt.humanBid(req.user._id, req.body.amount);
  if (!r.ok) throw conflict(r.message, r.error);
  res.json(r);
}

export async function results(req, res) {
  const auction = await loadAuction(req.params.id);
  if (!canView(auction, req.user)) throw forbidden('You are not part of this auction');
  const rt = await auctionManager.get(auction._id);
  const state = rt?.state || auction.state;
  if (!state) throw conflict('Auction has not started yet');
  const catalog = await auctionCatalog(state);
  res.json({
    auction: { id: auction._id.toString(), name: auction.name, mode: auction.mode, status: state.status, completedAt: state.completedAt },
    final: state.status === 'completed',
    rules: state.rules,
    results: computeResults(state),
    teams: state.teamOrder.map((id) => ({ ...computeTeamStats(state.teams[id], state.players, state.rules), squad: state.teams[id].squad, aiDifficulty: state.teams[id].aiDifficulty })),
    unsold: Object.values(state.players).filter((p) => p.status === 'unsold').map((p) => p.id),
    catalog,
  });
}

export async function bids(req, res) {
  const auction = await loadAuction(req.params.id);
  if (!canView(auction, req.user)) throw forbidden('You are not part of this auction');
  const filter = { auction: auction._id };
  if (req.query.lot) filter.lotNumber = Number(req.query.lot);
  const items = await Bid.find(filter).sort({ at: -1 }).limit(500).lean();
  res.json({ items });
}

export async function events(req, res) {
  const auction = await loadAuction(req.params.id);
  if (!canView(auction, req.user)) throw forbidden('You are not part of this auction');
  const items = await AuctionEvent.find({ auction: auction._id }).sort({ seq: -1 }).limit(300).lean();
  res.json({ items });
}
