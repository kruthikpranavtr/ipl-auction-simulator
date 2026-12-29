/**
 * Runtime layer: owns the authoritative in-memory engine state for each live auction,
 * drives server-side timers and AI bidders, broadcasts over Socket.IO and mirrors every
 * change into MongoDB. All mutations for one auction run on the single Node event loop
 * with no awaits between validation and application, so bids are strictly serialised.
 */
import {
  AUCTION_STATUS, ERR, ERR_MESSAGES, closeLot, completeAuction, computeResults, nominatePlayer,
  openNextLot, pauseAuction, pickAiBid, placeBid, playOut, publicState, resumeAuction, skipLot, startAuction, aiTeams,
} from '@ipl/shared';
import { Auction, AuctionEvent, AuctionRoom, Bid, GameResult, Squad, Team, User } from '../models/index.js';
import { buildEngineState } from './auctionService.js';
import { config } from '../config.js';

const rand = (a, b) => a + Math.random() * (b - a);

export class AuctionRuntime {
  constructor(auctionDoc, state, manager, seq = 0) {
    this.id = auctionDoc._id.toString();
    this.meta = {
      id: this.id,
      name: auctionDoc.name,
      mode: auctionDoc.mode,
      hostId: auctionDoc.host.toString(),
      roomCode: auctionDoc.roomCode || null,
    };
    this.state = state;
    this.manager = manager;
    this.seq = seq;
    this.timers = {};
    this.presence = new Map(); // userId -> Set(socketId)
    this.disconnectTimers = new Map(); // teamId -> timeout
    this.dbQueue = Promise.resolve();
    this.lastPersist = 0;
    this.destroyed = false;
    this.aiDelay = config.isTest ? [40, 90] : [550, 1600];
  }

  get io() {
    return this.manager.io;
  }

  get roomName() {
    return `auction:${this.id}`;
  }

  // ---------- helpers ----------
  teamOfUser(userId) {
    const uid = String(userId);
    return this.state.teamOrder.find((id) => this.state.teams[id].ownerId === uid) || null;
  }

  snapshot() {
    return { auction: this.meta, ...publicState(this.state, Date.now()) };
  }

  enqueue(fn) {
    this.dbQueue = this.dbQueue.then(fn).catch((e) => console.error(`[auction ${this.id}] db error`, e.message));
    return this.dbQueue;
  }

  logEvent(type, payload = {}) {
    const seq = ++this.seq;
    this.enqueue(() => AuctionEvent.create({ auction: this.id, seq, type, payload }));
  }

  emitEvent(type, payload = {}) {
    this.io?.to(this.roomName).emit('auction:event', { type, ...payload, at: Date.now() });
  }

  emitState() {
    this.io?.to(this.roomName).emit('auction:state', this.snapshot());
  }

  persist(immediate = false) {
    const doPersist = () => {
      this.lastPersist = Date.now();
      const snap = JSON.parse(JSON.stringify(this.state));
      return this.enqueue(() =>
        Auction.updateOne(
          { _id: this.id },
          { $set: { state: snap, stateVersion: snap.version, status: snap.status, completedAt: snap.completedAt ? new Date(snap.completedAt) : undefined } },
        ),
      );
    };
    clearTimeout(this.timers.persist);
    if (immediate || Date.now() - this.lastPersist > 1000) return doPersist();
    this.timers.persist = setTimeout(doPersist, 1000);
    return this.dbQueue;
  }

  afterChange({ persistNow = false } = {}) {
    if (this.destroyed) return;
    this.emitState();
    this.schedule();
    this.persist(persistNow);
  }

  clearTimers() {
    for (const k of ['lot', 'ai', 'next']) clearTimeout(this.timers[k]);
  }

  // ---------- scheduling ----------
  schedule() {
    this.clearTimers();
    const s = this.state;
    if (s.status !== AUCTION_STATUS.RUNNING) return;
    const now = Date.now();
    if (s.lot) {
      this.timers.lot = setTimeout(() => this.onLotTimer(), Math.max(0, s.lot.endsAt - now) + 25);
      this.scheduleAI();
    } else if (s.nextLotAt !== null) {
      this.timers.next = setTimeout(() => this.onNextLot(), Math.max(0, s.nextLotAt - now));
    } else {
      this.timers.next = setTimeout(() => this.onNextLot(), 0);
    }
  }

  scheduleAI() {
    const s = this.state;
    if (!s.lot || !aiTeams(s).length) return;
    const remaining = s.lot.endsAt - Date.now();
    let delay = rand(...this.aiDelay);
    if (remaining < delay + 300) {
      delay = remaining - rand(250, 700); // late "paddle up" drama
      if (delay <= 50) return; // too late for another bid
    }
    const version = s.version;
    this.timers.ai = setTimeout(() => {
      if (this.state.version !== version || this.state.status !== AUCTION_STATUS.RUNNING) return;
      const pick = pickAiBid(this.state);
      if (pick) this.applyBid(pick.teamId, pick.amount, { isAI: true });
    }, delay);
  }

  onLotTimer() {
    const s = this.state;
    if (s.status !== AUCTION_STATUS.RUNNING || !s.lot) return;
    if (Date.now() < s.lot.endsAt) return this.schedule();
    this.lotClosed(closeLot(s, Date.now()).result);
    this.afterChange({ persistNow: true });
  }

  /** Mirrors a finished lot into the database and tells the clients */
  lotClosed(result, quiet = false) {
    if (result.type === 'sold') {
      const { teamId, playerId, price, phase, lotNumber } = result;
      this.enqueue(async () => {
        const res = await Team.updateOne({ _id: teamId, purse: { $gte: price } }, { $inc: { purse: -price, squadCount: 1 } });
        if (res.modifiedCount !== 1) console.error(`[auction ${this.id}] purse update rejected for team ${teamId}`);
        await Squad.create({ auction: this.id, team: teamId, player: playerId, price, lotNumber, phase });
      });
    }
    this.logEvent(result.type, result);
    if (!quiet) this.emitEvent(result.type, result);
  }

  saveBid(bid, lot, byUserId = null) {
    this.enqueue(() =>
      Bid.create({ auction: this.id, team: bid.teamId, player: lot.playerId, lotNumber: lot.number, amount: bid.amount, byUser: byUserId, isAI: bid.isAI, at: new Date(bid.at) }),
    );
  }

  /** Solo mode: the other teams finish the bidding for this player at once */
  skip() {
    if (this.meta.mode !== 'solo') return { ok: false, error: 'Only in Solo mode' };
    const r = skipLot(this.state, Date.now(), { onBid: (bid, lot) => this.saveBid(bid, lot) });
    if (!r.ok) return { ...r, message: ERR_MESSAGES[r.error] || r.error };
    this.lotClosed(r.result);
    this.afterChange({ persistNow: true });
    return { ok: true };
  }

  /** Solo mode: the AI finishes the whole auction, also for the owner's team */
  playOut() {
    if (this.meta.mode !== 'solo') return { ok: false, error: 'Only in Solo mode' };
    const r = playOut(this.state, Date.now(), {
      onBid: (bid, lot) => this.saveBid(bid, lot),
      onLot: (lot) => this.logEvent('lot', { playerId: lot.playerId, number: lot.number, basePrice: lot.basePrice, phase: lot.phase }),
      onClosed: (result) => this.lotClosed(result, true),
    });
    if (!r.ok) return { ...r, message: ERR_MESSAGES[r.error] || r.error };
    this.finalize();
    return { ok: true };
  }

  onNextLot() {
    const s = this.state;
    if (s.status !== AUCTION_STATUS.RUNNING || s.lot) return;
    const r = openNextLot(s, Date.now());
    if (r.type === 'completed') return this.finalize();
    this.logEvent('lot', { playerId: r.lot.playerId, number: r.lot.number, basePrice: r.lot.basePrice, phase: r.lot.phase });
    this.emitEvent('lot', { playerId: r.lot.playerId, number: r.lot.number, phase: r.lot.phase });
    this.afterChange({ persistNow: true });
  }

  // ---------- commands ----------
  applyBid(teamId, amount, meta = {}) {
    const r = placeBid(this.state, teamId, amount, Date.now(), meta);
    if (!r.ok) return { ok: false, error: r.error, message: ERR_MESSAGES[r.error] || r.error, minNext: r.minNext };
    const lot = this.state.lot;
    this.saveBid(r.bid, lot, meta.byUserId || null);
    this.emitEvent('bid', { teamId, amount, playerId: lot.playerId, lotNumber: lot.number, isAI: Boolean(meta.isAI) });
    this.afterChange({ persistNow: true });
    return { ok: true, amount, teamId };
  }

  humanBid(userId, amount) {
    const teamId = this.teamOfUser(userId);
    if (!teamId) return { ok: false, error: ERR.UNKNOWN_TEAM, message: ERR_MESSAGES[ERR.UNKNOWN_TEAM] };
    if (this.state.teams[teamId].autoPilot) this.setAutoPilot(teamId, false);
    return this.applyBid(teamId, amount, { byUserId: String(userId) });
  }

  start() {
    const r = startAuction(this.state, Date.now());
    if (!r.ok) return r;
    this.logEvent('started', {});
    this.emitEvent('started', {});
    this.emitEvent('lot', { playerId: this.state.lot?.playerId, number: this.state.lot?.number });
    this.enqueue(() => Auction.updateOne({ _id: this.id }, { $set: { startedAt: new Date() } }));
    this.afterChange({ persistNow: true });
    return { ok: true };
  }

  pause() {
    const r = pauseAuction(this.state, Date.now());
    if (!r.ok) return { ...r, message: ERR_MESSAGES[r.error] || r.error };
    this.logEvent('paused');
    this.emitEvent('paused');
    this.afterChange({ persistNow: true });
    return r;
  }

  resume() {
    const r = resumeAuction(this.state, Date.now());
    if (!r.ok) return { ...r, message: r.error };
    this.logEvent('resumed');
    this.emitEvent('resumed');
    this.afterChange({ persistNow: true });
    return r;
  }

  nominate(playerId) {
    const r = nominatePlayer(this.state, String(playerId));
    if (r.ok) {
      this.logEvent('nominated', { playerId });
      this.afterChange();
    }
    return r;
  }

  end(reason = 'Ended by host') {
    if (this.state.status === AUCTION_STATUS.COMPLETED) return { ok: false, error: 'Already completed' };
    completeAuction(this.state, Date.now(), reason);
    this.finalize();
    return { ok: true };
  }

  async finalize() {
    this.clearTimers();
    const s = this.state;
    if (s.status !== AUCTION_STATUS.COMPLETED) completeAuction(s, Date.now());
    const results = computeResults(s);
    this.logEvent('completed', { reason: s.completionReason });
    this.emitEvent('completed', { reason: s.completionReason });
    this.emitState();
    this.persist(true);
    const winner = results.rankings[0];
    const humanTeams = s.teamOrder.map((id) => s.teams[id]).filter((t) => t.ownerType === 'human' && t.ownerId);
    await this.enqueue(async () => {
      await GameResult.updateOne(
        { auction: this.id },
        {
          $set: {
            name: this.meta.name,
            mode: this.meta.mode,
            host: this.meta.hostId,
            participants: humanTeams.map((t) => t.ownerId),
            winnerTeam: winner?.teamId,
            winnerName: winner?.name,
            summary: results,
            completedAt: new Date(s.completedAt),
          },
        },
        { upsert: true },
      );
      if (humanTeams.length) {
        await User.updateMany({ _id: { $in: humanTeams.map((t) => t.ownerId) } }, { $inc: { 'stats.auctionsPlayed': 1 } });
        const w = s.teams[winner?.teamId];
        if (w?.ownerType === 'human' && w.ownerId) await User.updateOne({ _id: w.ownerId }, { $inc: { 'stats.auctionsWon': 1 } });
      }
      await AuctionRoom.updateOne({ auction: this.id }, { $set: { status: 'closed' } });
    });
    this.manager.retire(this.id);
  }

  // ---------- presence / reconnection ----------
  setAutoPilot(teamId, on) {
    const team = this.state.teams[teamId];
    if (!team || team.autoPilot === on) return;
    team.autoPilot = on;
    this.state.version += 1;
    this.logEvent('autopilot', { teamId, on });
    this.emitEvent('autopilot', { teamId, on });
    this.afterChange();
  }

  userConnected(userId, socketId) {
    const uid = String(userId);
    if (!this.presence.has(uid)) this.presence.set(uid, new Set());
    this.presence.get(uid).add(socketId);
    const teamId = this.teamOfUser(uid);
    if (teamId) {
      clearTimeout(this.disconnectTimers.get(teamId));
      this.disconnectTimers.delete(teamId);
      if (this.state.teams[teamId].autoPilot) this.setAutoPilot(teamId, false);
    }
    this.emitPresence();
  }

  userDisconnected(userId, socketId) {
    const uid = String(userId);
    const set = this.presence.get(uid);
    if (!set) return;
    set.delete(socketId);
    if (set.size) return;
    this.presence.delete(uid);
    this.emitPresence();
    const teamId = this.teamOfUser(uid);
    if (!teamId || !this.state.rules.aiTakeoverOnDisconnect) return;
    if (this.state.status === AUCTION_STATUS.COMPLETED) return;
    const t = setTimeout(() => {
      this.disconnectTimers.delete(teamId);
      if (!this.presence.has(uid)) this.setAutoPilot(teamId, true);
    }, this.state.rules.disconnectGraceSec * 1000);
    this.disconnectTimers.set(teamId, t);
  }

  emitPresence() {
    this.io?.to(this.roomName).emit('auction:presence', { online: [...this.presence.keys()] });
  }

  destroy() {
    this.destroyed = true;
    this.clearTimers();
    clearTimeout(this.timers.persist);
    for (const t of this.disconnectTimers.values()) clearTimeout(t);
  }
}

class AuctionManager {
  constructor() {
    this.runtimes = new Map();
    this.loading = new Map();
    this.io = null;
  }

  setIO(io) {
    this.io = io;
  }

  async createRuntime(auctionDoc, state) {
    const last = await AuctionEvent.findOne({ auction: auctionDoc._id }).sort({ seq: -1 }).select('seq').lean();
    const rt = new AuctionRuntime(auctionDoc, state, this, last?.seq || 0);
    this.runtimes.set(rt.id, rt);
    return rt;
  }

  /** Get the live runtime, loading a persisted snapshot from MongoDB if needed. Returns null if not started. */
  async get(id) {
    id = String(id);
    if (this.runtimes.has(id)) return this.runtimes.get(id);
    if (this.loading.has(id)) return this.loading.get(id);
    const p = (async () => {
      const doc = await Auction.findById(id);
      if (!doc?.state) return null;
      const state = doc.state;
      if (state.status === AUCTION_STATUS.RUNNING) {
        // Server restarted mid-auction: resume paused so nobody loses a lot unfairly.
        state.status = AUCTION_STATUS.PAUSED;
        state.pausedRemainingMs = state.lot ? state.rules.bidTimerSec * 1000 : null;
        state.pausedNextLotMs = state.lot ? null : 0;
      }
      if (this.runtimes.has(id)) return this.runtimes.get(id);
      const rt = await this.createRuntime(doc, state);
      if (state.status !== AUCTION_STATUS.COMPLETED) rt.persist(true);
      else this.retire(rt.id);
      return rt;
    })().finally(() => this.loading.delete(id));
    this.loading.set(id, p);
    return p;
  }

  /** Build engine state (if not already built) and start the auction. */
  async start(auctionDoc) {
    let rt = await this.get(auctionDoc._id);
    if (!rt) {
      const state = await buildEngineState(auctionDoc);
      if (auctionDoc.roomCode) state.roomCode = auctionDoc.roomCode;
      rt = this.runtimes.get(auctionDoc._id.toString()) || (await this.createRuntime(auctionDoc, state));
    }
    return { rt, result: rt.start() };
  }

  retire(id) {
    const rt = this.runtimes.get(id);
    if (!rt) return;
    // keep completed runtimes briefly so clients can fetch final state, then free memory
    setTimeout(() => {
      if (this.runtimes.get(id) === rt) {
        rt.destroy();
        this.runtimes.delete(id);
      }
    }, config.isTest ? 50 : 10 * 60_000).unref?.();
  }

  async restoreActive() {
    const docs = await Auction.find({ status: { $in: ['running', 'paused'] } }).select('_id');
    for (const d of docs) await this.get(d._id);
    return docs.length;
  }

  active() {
    return [...this.runtimes.values()].map((rt) => ({
      id: rt.id,
      name: rt.meta.name,
      mode: rt.meta.mode,
      roomCode: rt.meta.roomCode,
      status: rt.state.status,
      phase: rt.state.phase,
      lotNumber: rt.state.lotNumber,
      totalLots: rt.state.totalLots,
      queueLength: rt.state.queue.length,
      online: rt.presence.size,
    }));
  }

  async shutdown() {
    for (const rt of this.runtimes.values()) {
      rt.persist(true);
      await rt.dbQueue;
      rt.destroy();
    }
    this.runtimes.clear();
  }
}

export const auctionManager = new AuctionManager();
