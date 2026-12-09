import { z } from 'zod';
import { createAuctionSchema } from '../services/auctionService.js';
import { createRoom, findRoom, isParticipant, joinRoom, roomState } from '../services/roomService.js';
import { forbidden } from '../utils/http.js';
import { onlineInRoom } from '../sockets/presence.js';

export const createRoomSchema = createAuctionSchema.omit({ mode: true, userTeamIndex: true });
export const joinSchema = z.object({ code: z.string().trim().min(4).max(8) });

export async function create(req, res) {
  const room = await createRoom(req.user, req.body);
  res.status(201).json({ room: await roomState(room, onlineInRoom(room.code)) });
}

export async function join(req, res) {
  const room = await joinRoom(req.user, req.body.code);
  res.json({ room: await roomState(room, onlineInRoom(room.code)) });
}

export async function get(req, res) {
  const room = await findRoom(req.params.id);
  if (!isParticipant(room, req.user) && req.user.role !== 'admin') throw forbidden('Join this room with its code first');
  res.json({ room: await roomState(room, onlineInRoom(room.code)) });
}
