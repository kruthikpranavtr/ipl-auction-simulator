import { connectDB, disconnectDB } from '../db.js';
import { ensureSeed } from './seedLib.js';

await connectDB();
await ensureSeed({ onlyIfEmpty: false });
await disconnectDB();
