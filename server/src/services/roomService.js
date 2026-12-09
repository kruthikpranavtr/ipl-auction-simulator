import { Auction, AuctionRoom, Team, User } from '../models/index.js';
import { generateRoomCode } from '../utils/roomCode.js';
import { badRequest, conflict, forbidden, notFound, isObjectId } from '../utils/http.js';
import { createAuction } from './auctionService.js';

export async function createRoom(hostUser, input) {
  const { auction, teams } = await createAuction(hostUser, { ...input, mode: 'friends' });
  let room;
  for (let attempt = 0; attempt < 5 && !room; attempt++) {
    try {
      room = await AuctionRoom.create({
        code: generateRoomCode(),
        auction: auction._id,
        host: hostUser._id,
        participants: [{ user: hostUser._id, name: hostUser.name }],
        maxParticipants: teams.length,
      });
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }
  if (!room) throw new Error('Could not allocate a room code');
  auction.room = room._id;
  auction.roomCode = room.code;
  await auction.save();
  return room;
}

export async function findRoom(idOrCode) {
  const q = isObjectId(idOrCode) ? { _id: idOrCode } : { code: String(idOrCode || '').toUpperCase().trim() };
  const room = await AuctionRoom.findOne(q);
  if (!room) throw notFound('Room not found');
  return room;
}

export function isParticipant(room, user) {
  const uid = user._id.toString();
  return room.participants.some((p) => p.user.toString() === uid);
}

export async function joinRoom(user, code) {
  const room = await findRoom(code);
  if (isParticipant(room, user)) return room; // rejoin / reconnect
  if (room.status !== 'lobby') throw conflict('This auction has already started', 'ROOM_STARTED');
  const updated = await AuctionRoom.findOneAndUpdate(
    { _id: room._id, status: 'lobby', 'participants.user': { $ne: user._id }, $expr: { $lt: [{ $size: '$participants' }, '$maxParticipants'] } },
    { $push: { participants: { user: user._id, name: user.name } } },
    { new: true },
  );
  if (!updated) {
    const fresh = await AuctionRoom.findById(room._id);
    if (fresh && isParticipant(fresh, user)) return fresh;
    throw conflict('Room is full', 'ROOM_FULL');
  }
  await Auction.updateOne({ _id: room.auction }, { $addToSet: { participants: user._id } });
  return updated;
}

export async function leaveRoom(user, room) {
  if (room.status !== 'lobby') return room;
  if (room.host.toString() === user._id.toString()) throw badRequest('The host cannot leave the lobby');
  await Team.updateOne({ auction: room.auction, owner: user._id }, { $set: { owner: null, ownerType: 'ai', ownerName: 'AI' } });
  room.participants = room.participants.filter((p) => p.user.toString() !== user._id.toString());
  await room.save();
  await Auction.updateOne({ _id: room.auction }, { $pull: { participants: user._id } });
  return room;
}

/** Atomically claim an unowned team; releases any team the user held before. */
export async function claimTeam(user, room, teamId) {
  if (room.status !== 'lobby') throw conflict('Teams are locked once the auction starts');
  if (!isParticipant(room, user)) throw forbidden('Join the room first');
  if (!isObjectId(teamId)) throw badRequest('Invalid team');
  const current = await Team.findOne({ auction: room.auction, owner: user._id });
  if (current && current._id.toString() === teamId) return current;
  const team = await Team.findOneAndUpdate(
    { _id: teamId, auction: room.auction, owner: null },
    { $set: { owner: user._id, ownerType: 'human', ownerName: user.name } },
    { new: true },
  );
  if (!team) throw conflict('That team is already taken', 'TEAM_TAKEN');
  if (current) await Team.updateOne({ _id: current._id }, { $set: { owner: null, ownerType: 'ai', ownerName: `AI (${current.aiDifficulty})` } });
  await AuctionRoom.updateOne({ _id: room._id, 'participants.user': user._id }, { $set: { 'participants.$.team': team._id, 'participants.$.ready': false } });
  return team;
}

export async function setReady(user, room, ready) {
  if (!isParticipant(room, user)) throw forbidden('Join the room first');
  const team = await Team.findOne({ auction: room.auction, owner: user._id });
  if (ready && !team) throw badRequest('Pick a team before marking ready');
  await AuctionRoom.updateOne({ _id: room._id, 'participants.user': user._id }, { $set: { 'participants.$.ready': Boolean(ready) } });
}

export async function updateTeamSettings(user, room, teamId, patch) {
  if (room.host.toString() !== user._id.toString()) throw forbidden('Only the host can change settings');
  if (room.status !== 'lobby') throw conflict('Settings are locked once the auction starts');
  const set = {};
  if (patch.name) set.name = String(patch.name).trim().slice(0, 40);
  if (patch.shortName) set.shortName = String(patch.shortName).trim().slice(0, 5).toUpperCase();
  if (['easy', 'medium', 'hard'].includes(patch.aiDifficulty)) set.aiDifficulty = patch.aiDifficulty;
  if (/^#[0-9a-fA-F]{6}$/.test(patch.color || '')) set.color = patch.color;
  await Team.updateOne({ _id: teamId, auction: room.auction }, { $set: set });
}

export async function roomState(room, onlineUserIds = []) {
  const [auction, teams] = await Promise.all([
    Auction.findById(room.auction).select('name rules status host aiDifficulty mode'),
    Team.find({ auction: room.auction }).sort({ index: 1 }).lean(),
  ]);
  const online = new Set(onlineUserIds.map(String));
  return {
    id: room._id.toString(),
    code: room.code,
    status: room.status,
    auctionId: room.auction.toString(),
    name: auction?.name,
    hostId: room.host.toString(),
    rules: auction?.rules,
    aiDifficulty: auction?.aiDifficulty,
    maxParticipants: room.maxParticipants,
    participants: room.participants.map((p) => ({
      userId: p.user.toString(),
      name: p.name,
      teamId: p.team?.toString() || null,
      ready: p.ready,
      connected: online.has(p.user.toString()),
    })),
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
  };
}

export async function markRoomLive(room) {
  await AuctionRoom.updateOne({ _id: room._id }, { $set: { status: 'live' } });
  await Auction.updateOne({ _id: room.auction, status: 'lobby' }, { $set: { status: 'ready' } });
}

export { User };
