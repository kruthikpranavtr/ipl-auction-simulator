import 'dotenv/config';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

if (isProd && (!env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
  throw new Error('JWT_SECRET must be set (32+ chars) in production');
}
if (isProd && !env.MONGODB_URI) {
  throw new Error('MONGODB_URI must be set in production');
}

export const config = {
  isProd,
  isTest: env.NODE_ENV === 'test',
  port: Number(env.PORT) || 4000,
  mongoUri: env.MONGODB_URI || '',
  // Dev-only fallback secret. Production refuses to start without JWT_SECRET (see above).
  jwtSecret: env.JWT_SECRET || 'dev-only-insecure-secret-change-me-please-0000',
  jwtExpiresIn: env.JWT_EXPIRES_IN || '7d',
  clientOrigins: (env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  adminEmail: env.ADMIN_EMAIL || '',
  adminPassword: env.ADMIN_PASSWORD || '',
  memoryDbPath: env.MEMORY_DB_PATH || '.data/mongo',
};
