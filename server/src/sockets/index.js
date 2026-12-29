import { Server } from 'socket.io';
import { config } from '../config.js';
import { authenticate } from '../middleware/auth.js';
import { checkRevokedOnConnect } from '../firebase.js';
import { auctionManager } from '../services/auctionManager.js';
import { auctionCatalog, canView, loadAuction } from '../services/auctionService.js';
import {
  claimTeam, findRoom, isParticipant, joinRoom, leaveRoom, markRoomLive, roomState, setReady, updateTeamSettings,
} from '../services/roomService.js';
import { Auction, Team } from '../models/index.js';
import { lobbyJoin, lobbyLeave, onlineInRoom } from './presence.js';

/** Wrap a handler: always answers the ack with { ok, error?, ...data } and never throws. */
const handler = (fn) => async (payload, ack) => {
  const reply = typeof ack === 'function' ? ack : () => {};
  try {
    const data = await fn(payload || {});
    reply({ ok: true, ...(data || {}) });
  } catch (e) {
    if (!e.status || e.status >= 500) console.error('[socket]', e);
    reply({ ok: false, error: e.code || 'ERROR', message: e.status && e.status < 500 ? e.message : 'Server error' });
  }
};

export function createSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: config.clientOrigins, credentials: true },
    connectionStateRecovery: { maxDisconnectionDuration: 60_000 },
    pingInterval: 10_000,
    pingTimeout: 8_000,
    maxHttpBufferSize: 100_000,
  });
  auctionManager.setIO(io);

  // Every connection must present a verified Firebase ID token (checked for revocation too).
  // The identity is the token's uid -> linked MongoDB user; nothing the client sends can change it.
  io.use(async (socket, next) => {
    try {
      const { decoded, user } = await authenticate(socket.handshake.auth?.token, { checkRevoked: checkRevokedOnConnect() });
      if (!user) return next(Object.assign(new Error('PROFILE_NOT_LINKED'), { data: { code: 'PROFILE_NOT_LINKED' } }));
      socket.data.user = user;
      socket.data.firebaseUid = decoded.uid;
      socket.data.tokenExpiresAt = decoded.exp * 1000;
      socket.data.auctions = new Set();
      socket.data.lobbies = new Set();
      next();
    } catch (e) {
      next(Object.assign(new Error(e.code || 'UNAUTHORIZED'), { data: { code: e.code || 'UNAUTHORIZED' } }));
    }
  });

  const broadcastRoom = async (code) => {
    const room = await findRoom(code);
    io.to(`room:${code}`).emit('room:state', await roomState(room, onlineInRoom(code)));
    return room;
  };

  // Wrong room codes per user in the last minute, so that codes cannot be guessed over many connections
  const misses = new Map();
  const sweep = setInterval(() => misses.clear(), 60_000);
  sweep.unref();

  io.on('connection', (socket) => {
    const user = socket.data.user;
    const uid = user._id.toString();
    // simple per-socket bid throttle (max 8 bids / second)
    let bidWindow = { start: 0, count: 0 };
    // and no more than 40 messages of any kind per second
    let second = { start: 0, count: 0 };
    socket.use((_packet, next) => {
      const now = Date.now();
      if (now - second.start > 1000) second = { start: now, count: 0 };
      if (++second.count <= 40) next();
      else if (second.count > 200) socket.disconnect(true);
    });

    // ID tokens last about an hour; auctions can run longer. The socket is closed when its token
    // expires unless the client sends a fresh token for the SAME Firebase user with 'auth:refresh'.
    let expiryTimer = null;
    const armExpiry = () => {
      clearTimeout(expiryTimer);
      const ms = Math.max(0, socket.data.tokenExpiresAt - Date.now());
      expiryTimer = setTimeout(() => {
        socket.emit('auth:expired', { code: 'TOKEN_EXPIRED' });
        socket.disconnect(true);
      }, Math.min(ms, 2 ** 31 - 1));
    };
    armExpiry();
    socket.on('auth:refresh', handler(async ({ token }) => {
      const { decoded } = await authenticate(token, { checkRevoked: checkRevokedOnConnect() });
      if (decoded.uid !== socket.data.firebaseUid) {
        throw Object.assign(new Error('Token belongs to a different user'), { status: 403, code: 'FORBIDDEN' });
      }
      socket.data.tokenExpiresAt = decoded.exp * 1000;
      armExpiry();
      return { expiresAt: socket.data.tokenExpiresAt };
    }));

    // ----- auction -----
    socket.on('auction:join', handler(async ({ auctionId }) => {
      const auction = await loadAuction(auctionId);
      if (!canView(auction, user)) throw Object.assign(new Error('You are not part of this auction'), { status: 403, code: 'FORBIDDEN' });
      socket.join(`auction:${auction._id}`);
      socket.data.auctions.add(auction._id.toString());
      const rt = await auctionManager.get(auction._id);
      const myTeam = await Team.findOne({ auction: auction._id, owner: user._id }).select('_id').lean();
      if (rt) rt.userConnected(uid, socket.id);
      return {
        meta: { id: auction._id.toString(), name: auction.name, mode: auction.mode, status: auction.status, hostId: auction.host.toString(), roomCode: auction.roomCode },
        myTeamId: myTeam?._id.toString() || null,
        isHost: auction.host.toString() === uid,
        state: rt ? rt.snapshot() : null,
        catalog: rt ? await auctionCatalog(rt.state) : null,
        online: rt ? [...rt.presence.keys()] : [],
      };
    }));

    socket.on('auction:leave', handler(async ({ auctionId }) => {
      socket.leave(`auction:${auctionId}`);
      socket.data.auctions.delete(String(auctionId));
      (await auctionManager.get(auctionId))?.userDisconnected(uid, socket.id);
    }));

    socket.on('auction:bid', handler(async ({ auctionId, amount }) => {
      const now = Date.now();
      if (now - bidWindow.start > 1000) bidWindow = { start: now, count: 0 };
      if (++bidWindow.count > 8) throw Object.assign(new Error('Slow down'), { status: 429, code: 'RATE_LIMITED' });
      if (!socket.data.auctions.has(String(auctionId))) throw Object.assign(new Error('Join the auction first'), { status: 403, code: 'FORBIDDEN' });
      const rt = await auctionManager.get(auctionId);
      if (!rt) throw Object.assign(new Error('Auction has not started'), { status: 409, code: 'NOT_STARTED' });
      const r = rt.humanBid(uid, Number(amount));
      if (!r.ok) throw Object.assign(new Error(r.message), { status: 409, code: r.error });
      return r;
    }));

    socket.on('auction:control', handler(async ({ auctionId, action, playerId }) => {
      const auction = await loadAuction(auctionId);
      if (auction.host.toString() !== uid && user.role !== 'admin') {
        throw Object.assign(new Error('Only the host can control the auction'), { status: 403, code: 'FORBIDDEN' });
      }
      if (action === 'start') {
        if (auction.status === 'lobby') throw Object.assign(new Error('Start from the lobby'), { status: 409 });
        const { rt, result } = await auctionManager.start(auction);
        rt.userConnected(uid, socket.id);
        if (!result.ok) throw Object.assign(new Error(result.error), { status: 409 });
        return {};
      }
      const rt = await auctionManager.get(auction._id);
      if (!rt) throw Object.assign(new Error('Auction has not started'), { status: 409 });
      const r = action === 'pause' ? rt.pause() : action === 'resume' ? rt.resume() : action === 'end' ? rt.end() : action === 'nominate' ? rt.nominate(playerId) : action === 'skip' ? rt.skip() : action === 'playout' ? rt.playOut() : { ok: false, error: 'Unknown action' };
      if (!r.ok) throw Object.assign(new Error(r.message || r.error), { status: 409, code: r.error });
      return {};
    }));

    // ----- multiplayer lobby -----
    socket.on('room:join', handler(async ({ code }) => {
      if ((misses.get(uid) || 0) >= 10) throw Object.assign(new Error('Too many wrong codes. Try again in a minute.'), { status: 429, code: 'RATE_LIMITED' });
      const room = await joinRoom(user, code).catch((e) => {
        if (e.status === 404) misses.set(uid, (misses.get(uid) || 0) + 1);
        throw e;
      });
      socket.join(`room:${room.code}`);
      socket.data.lobbies.add(room.code);
      lobbyJoin(room.code, uid, socket.id);
      await broadcastRoom(room.code);
      return { room: await roomState(room, onlineInRoom(room.code)) };
    }));

    socket.on('room:leave', handler(async ({ code }) => {
      const room = await findRoom(code);
      await leaveRoom(user, room);
      socket.leave(`room:${room.code}`);
      socket.data.lobbies.delete(room.code);
      lobbyLeave(room.code, uid, socket.id);
      await broadcastRoom(room.code);
    }));

    socket.on('room:claimTeam', handler(async ({ code, teamId }) => {
      const room = await findRoom(code);
      await claimTeam(user, room, teamId);
      await broadcastRoom(room.code);
    }));

    socket.on('room:ready', handler(async ({ code, ready }) => {
      const room = await findRoom(code);
      await setReady(user, room, ready);
      await broadcastRoom(room.code);
    }));

    socket.on('room:updateTeam', handler(async ({ code, teamId, patch }) => {
      const room = await findRoom(code);
      await updateTeamSettings(user, room, teamId, patch || {});
      await broadcastRoom(room.code);
    }));

    socket.on('room:start', handler(async ({ code, force }) => {
      const room = await findRoom(code);
      if (room.host.toString() !== uid) throw Object.assign(new Error('Only the host can start'), { status: 403, code: 'FORBIDDEN' });
      if (room.status !== 'lobby') throw Object.assign(new Error('Already started'), { status: 409 });
      const state = await roomState(room, onlineInRoom(room.code));
      if (!state.teams.some((t) => t.ownerType === 'human')) throw Object.assign(new Error('At least one player must pick a team'), { status: 400 });
      const notReady = state.participants.filter((p) => p.teamId && !p.ready && p.userId !== uid);
      if (notReady.length && !force) {
        throw Object.assign(new Error(`Waiting for: ${notReady.map((p) => p.name).join(', ')}`), { status: 409, code: 'NOT_READY' });
      }
      await markRoomLive(room);
      const auction = await Auction.findById(room.auction);
      const { result } = await auctionManager.start(auction);
      if (!result.ok) throw Object.assign(new Error(result.error), { status: 409 });
      io.to(`room:${room.code}`).emit('room:started', { auctionId: auction._id.toString() });
      await broadcastRoom(room.code);
      return { auctionId: auction._id.toString() };
    }));

    socket.on('disconnect', async () => {
      clearTimeout(expiryTimer);
      for (const id of socket.data.auctions) (await auctionManager.get(id).catch(() => null))?.userDisconnected(uid, socket.id);
      for (const code of socket.data.lobbies) {
        lobbyLeave(code, uid, socket.id);
        broadcastRoom(code).catch(() => {});
      }
    });
  });

  return io;
}

export { isParticipant };
