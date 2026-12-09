import mongoose from 'mongoose';

const participantSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: String,
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
    ready: { type: Boolean, default: false },
    connected: { type: Boolean, default: false },
    lastSeen: Date,
  },
  { _id: false },
);

const roomSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true },
    auction: { type: mongoose.Schema.Types.ObjectId, ref: 'Auction', required: true },
    host: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    participants: [participantSchema],
    status: { type: String, enum: ['lobby', 'live', 'closed'], default: 'lobby', index: true },
    maxParticipants: { type: Number, default: 10 },
  },
  { timestamps: true },
);

export const AuctionRoom = mongoose.model('AuctionRoom', roomSchema);
