import mongoose from 'mongoose';

const bidSchema = new mongoose.Schema(
  {
    auction: { type: mongoose.Schema.Types.ObjectId, ref: 'Auction', required: true },
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    player: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', required: true },
    lotNumber: { type: Number, required: true },
    amount: { type: Number, required: true, min: 1 },
    byUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    isAI: { type: Boolean, default: false },
    at: { type: Date, required: true },
  },
  { timestamps: false },
);
bidSchema.index({ auction: 1, lotNumber: 1, amount: 1 }, { unique: true }); // no two bids of same amount on a lot

export const Bid = mongoose.model('Bid', bidSchema);
