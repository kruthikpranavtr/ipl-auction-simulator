import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema(
  {
    auction: { type: mongoose.Schema.Types.ObjectId, ref: 'Auction', required: true, index: true },
    index: { type: Number, required: true },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    shortName: { type: String, required: true, trim: true, maxlength: 5 },
    color: { type: String, default: '#f97316' },
    ownerType: { type: String, enum: ['human', 'ai'], default: 'ai' },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    ownerName: { type: String, default: 'AI' },
    aiDifficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
    purse: { type: Number, required: true, min: 0 }, // lakhs; decremented atomically on purchase
    initialPurse: { type: Number, required: true },
    squadCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);
teamSchema.index({ auction: 1, index: 1 }, { unique: true });
teamSchema.index({ auction: 1, owner: 1 });

export const Team = mongoose.model('Team', teamSchema);
