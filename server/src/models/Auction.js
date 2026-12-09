import mongoose from 'mongoose';
import { GAME_MODES } from '@ipl/shared';

const auctionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    mode: { type: String, enum: GAME_MODES, required: true },
    host: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true }],
    status: { type: String, enum: ['lobby', 'ready', 'running', 'paused', 'completed'], default: 'ready', index: true },
    rules: { type: mongoose.Schema.Types.Mixed, required: true },
    aiDifficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'AuctionRoom' },
    roomCode: { type: String, index: true },
    // Authoritative engine snapshot, persisted after every state change (throttled during bidding).
    state: { type: mongoose.Schema.Types.Mixed },
    stateVersion: { type: Number, default: 0 },
    startedAt: Date,
    completedAt: Date,
  },
  { timestamps: true, minimize: false },
);
auctionSchema.index({ status: 1, updatedAt: -1 });

export const Auction = mongoose.model('Auction', auctionSchema);
