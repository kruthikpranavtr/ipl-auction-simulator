import http from 'node:http';
import { config } from './config.js';
import { connectDB, disconnectDB } from './db.js';
import { createApp } from './app.js';
import { createSocketServer } from './sockets/index.js';
import { auctionManager } from './services/auctionManager.js';
import { ensureSeed } from './scripts/seedLib.js';

async function main() {
  await connectDB();
  await ensureSeed({ onlyIfEmpty: true });
  const app = createApp();
  const server = http.createServer(app);
  createSocketServer(server);
  const restored = await auctionManager.restoreActive();
  if (restored) console.log(`[auction] restored ${restored} active auction(s) (paused)`);
  server.listen(config.port, () => console.log(`[server] listening on http://localhost:${config.port}`));

  const shutdown = async (sig) => {
    console.log(`[server] ${sig} received, shutting down`);
    await auctionManager.shutdown();
    server.close();
    await disconnectDB();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error('[server] fatal', e);
  process.exit(1);
});
