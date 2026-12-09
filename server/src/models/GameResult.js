import mongoose from 'mongoose';

const gameResultSchema = new mongoose.Schema(
  {
    auction: { type: mongoose.Schema.Types.ObjectId, ref: 'Auction', required: true, unique: true },
    name: String,
    mode: String,
    host: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true }],
    winnerTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' },
    winnerName: String,
    summary: { type: mongoose.Schema.Types.Mixed },
    completedAt: Date,
  },
  { timestamps: true, minimize: false },
);

export const GameResult = mongoose.model('GameResult', gameResultSchema);
