import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { config } from './config.js';

let memoryServer = null;

/**
 * Connect to MongoDB. If MONGODB_URI is not set (local development only), start a real
 * mongod via mongodb-memory-server whose data is persisted to server/.data/mongo.
 */
export async function connectDB({ uri = config.mongoUri, ephemeral = false } = {}) {
  let target = uri;
  if (!target) {
    if (config.isProd) throw new Error('MONGODB_URI is required in production');
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const opts = {};
    if (!ephemeral) {
      const dbPath = path.resolve(config.memoryDbPath);
      fs.mkdirSync(dbPath, { recursive: true });
      opts.instance = { dbPath, storageEngine: 'wiredTiger', port: 27027 };
    }
    memoryServer = await MongoMemoryServer.create(opts);
    target = memoryServer.getUri('ipl_auction');
    if (!config.isTest) console.log(`[db] Using local embedded MongoDB at ${target}${ephemeral ? '' : ' (persisted)'}`);
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(target, { autoIndex: true });
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes().catch(() => m.init())));
  return mongoose.connection;
}

export async function disconnectDB() {
  // The embedded mongod is stopped abruptly (no clean shutdown), and WiredTiger only checkpoints
  // about once a minute, so flush to disk first or the last writes would be lost.
  if (memoryServer && mongoose.connection.readyState === 1) {
    await mongoose.connection.db.admin().command({ fsync: 1 }).catch((e) => console.error('[db] fsync failed:', e.message));
  }
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
  memoryServer = null;
}
