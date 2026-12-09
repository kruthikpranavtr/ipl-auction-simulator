import { Auction, AuctionRoom, GameResult, Player, User } from '../models/index.js';
import { auctionManager } from '../services/auctionManager.js';

export async function overview(_req, res) {
  const [players, available, users, auctions, completed, rooms] = await Promise.all([
    Player.countDocuments(),
    Player.countDocuments({ available: true }),
    User.countDocuments(),
    Auction.countDocuments(),
    Auction.countDocuments({ status: 'completed' }),
    AuctionRoom.countDocuments({ status: { $in: ['lobby', 'live'] } }),
  ]);
  res.json({ players, available, users, auctions, completed, openRooms: rooms, live: auctionManager.active() });
}

export async function auctions(_req, res) {
  const items = await Auction.find().sort({ updatedAt: -1 }).limit(200).select('name mode status roomCode host createdAt completedAt').populate('host', 'name email').lean();
  const results = await GameResult.find({ auction: { $in: items.map((a) => a._id) } }).select('auction winnerName').lean();
  const winners = Object.fromEntries(results.map((r) => [r.auction.toString(), r.winnerName]));
  res.json({ items: items.map((a) => ({ ...a, id: a._id.toString(), winnerName: winners[a._id.toString()] || null })) });
}

export async function rooms(_req, res) {
  const items = await AuctionRoom.find({ status: { $in: ['lobby', 'live'] } }).sort({ updatedAt: -1 }).limit(100).populate('host', 'name').lean();
  res.json({ items: items.map((r) => ({ id: r._id.toString(), code: r.code, status: r.status, host: r.host?.name, participants: r.participants.length, auctionId: r.auction.toString(), createdAt: r.createdAt })) });
}

export async function users(_req, res) {
  const items = await User.find().sort({ createdAt: -1 }).limit(200).lean();
  res.json({ items: items.map((u) => ({ id: u._id.toString(), name: u.name, email: u.email, role: u.role, isGuest: u.isGuest, stats: u.stats, createdAt: u.createdAt })) });
}

export async function setRole(req, res) {
  const role = req.body?.role === 'admin' ? 'admin' : 'user';
  const u = await User.findByIdAndUpdate(req.params.id, { $set: { role } }, { new: true });
  if (!u) return res.status(404).json({ error: { message: 'User not found' } });
  res.json({ user: u.toPublic() });
}
