import mongoose from 'mongoose';

/** One row per purchased player. Unique (auction, player) prevents duplicate purchases at the DB level. */
const squadSchema = new mongoose.Schema(
  {
    auction: { type: mongoose.Schema.Types.ObjectId, ref: 'Auction', required: true },
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
    player: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', required: true },
    price: { type: Number, required: true, min: 1 },
    lotNumber: Number,
    phase: { type: String, enum: ['main', 'reauction'], default: 'main' },
  },
  { timestamps: true },
);
squadSchema.index({ auction: 1, player: 1 }, { unique: true });

export const Squad = mongoose.model('Squad', squadSchema);
