import mongoose from 'mongoose';

/** Append-only audit log of everything that happened in an auction. */
const eventSchema = new mongoose.Schema(
  {
    auction: { type: mongoose.Schema.Types.ObjectId, ref: 'Auction', required: true },
    seq: { type: Number, required: true },
    type: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed },
    at: { type: Date, default: Date.now },
  },
  { minimize: false },
);
eventSchema.index({ auction: 1, seq: 1 }, { unique: true });

export const AuctionEvent = mongoose.model('AuctionEvent', eventSchema);
