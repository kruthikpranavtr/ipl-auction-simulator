// Usage: npm run make-admin -w server -- someone@example.com
import { connectDB, disconnectDB } from '../db.js';
import { User } from '../models/index.js';

const email = (process.argv[2] || '').toLowerCase();
if (!email) {
  console.error('Usage: npm run make-admin -w server -- <email>');
  process.exit(1);
}
await connectDB();
const u = await User.findOneAndUpdate({ email }, { $set: { role: 'admin' } }, { new: true });
console.log(u ? `${u.email} is now an admin` : `No user with email ${email} — register first`);
await disconnectDB();
