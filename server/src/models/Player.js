import mongoose from 'mongoose';
import { ROLES } from '@ipl/shared';

const playerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    nationality: { type: String, required: true, trim: true, maxlength: 40 },
    role: { type: String, enum: ROLES, required: true },
    battingStyle: { type: String, trim: true, default: '' },
    bowlingStyle: { type: String, trim: true, default: '' },
    basePrice: { type: Number, required: true, min: 1, validate: Number.isInteger }, // lakhs
    rating: { type: Number, required: true, min: 1, max: 100 },
    photoUrl: { type: String, default: '' }, // only properly licensed images (https)
    photoCredit: { type: String, default: '' }, // author · licence · source
    photoSourceUrl: { type: String, default: '' }, // licence/description page of the image
    // Verified IPL statistics. Left empty unless imported from a verified, licensed source.
    stats: {
      season: { type: String, default: '' },
      matches: Number,
      runs: Number,
      battingAverage: Number,
      strikeRate: Number,
      wickets: Number,
      economy: Number,
      bowlingAverage: Number,
      source: { type: String, default: '' },
    },
    previousTeam: { type: String, default: '' },
    lastPrice: { type: Number, min: 0 }, // real price for `season` in lakhs, when known
    season: { type: String, default: '' },
    available: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: true }, // ratings/base prices are simulator values
    dataSource: { type: String, default: '' },
  },
  { timestamps: true },
);
playerSchema.index({ name: 1, season: 1 }, { unique: true });
playerSchema.index({ role: 1, rating: -1 });
playerSchema.index({ name: 'text', nationality: 'text', previousTeam: 'text' });

export const Player = mongoose.model('Player', playerSchema);
