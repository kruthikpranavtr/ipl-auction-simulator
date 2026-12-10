import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    email: { type: String, trim: true, lowercase: true, maxlength: 120 },
    // Firebase Authentication uid: the only identity the server trusts. Passwords live in Firebase,
    // never here. Legacy (pre-Firebase) users have no firebaseUid until they are linked.
    firebaseUid: { type: String, trim: true, maxlength: 128 },
    authProvider: { type: String, enum: ['password', 'anonymous', 'google.com', 'other'], default: undefined },
    role: { type: String, enum: ['user', 'admin'], default: 'user', index: true },
    isGuest: { type: Boolean, default: false },
    stats: {
      auctionsPlayed: { type: Number, default: 0 },
      auctionsWon: { type: Number, default: 0 },
    },
  },
  { timestamps: true },
);
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
userSchema.index({ firebaseUid: 1 }, { unique: true, partialFilterExpression: { firebaseUid: { $type: 'string' } } });

userSchema.methods.toPublic = function toPublic() {
  return { id: this._id.toString(), name: this.name, email: this.email, role: this.role, isGuest: this.isGuest, stats: this.stats, createdAt: this.createdAt };
};

export const User = mongoose.model('User', userSchema);
