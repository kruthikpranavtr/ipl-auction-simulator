import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import routes from './routes/index.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.clientOrigins, credentials: true }));
  app.use('/api', apiLimiter);
  // Only the admin's player import needs large requests; its route reads them after checking the admin
  const json = express.json({ limit: '100kb' });
  app.use((req, res, next) => (req.path === '/api/players/import' ? next() : json(req, res, next)));
  app.use('/api', routes);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
