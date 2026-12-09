/** Lobby presence: room code -> Map(userId -> Set(socketId)). In-memory, per server instance. */
const rooms = new Map();

export function lobbyJoin(code, userId, socketId) {
  if (!rooms.has(code)) rooms.set(code, new Map());
  const m = rooms.get(code);
  if (!m.has(userId)) m.set(userId, new Set());
  m.get(userId).add(socketId);
}

export function lobbyLeave(code, userId, socketId) {
  const m = rooms.get(code);
  const set = m?.get(userId);
  if (!set) return;
  set.delete(socketId);
  if (!set.size) m.delete(userId);
  if (!m.size) rooms.delete(code);
}

export function onlineInRoom(code) {
  return [...(rooms.get(code)?.keys() || [])];
}
