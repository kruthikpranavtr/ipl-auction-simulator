import 'dotenv/config';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

if (isProd && !env.FIREBASE_PROJECT_ID) {
  throw new Error('FIREBASE_PROJECT_ID must be set in production');
}
if (isProd && env.FIREBASE_AUTH_EMULATOR_HOST) {
  // The Admin SDK accepts unsigned tokens when the emulator is configured: never in production.
  throw new Error('FIREBASE_AUTH_EMULATOR_HOST must not be set in production');
}
if (isProd && !env.MONGODB_URI) {
  throw new Error('MONGODB_URI must be set in production');
}

// Local development: a demo- project only exists in the emulator, so default to the local Auth emulator.
if (!isProd && !env.FIREBASE_AUTH_EMULATOR_HOST && (env.FIREBASE_PROJECT_ID || 'demo-ipl-auction').startsWith('demo-')) {
  env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
}

export const config = {
  isProd,
  isTest: env.NODE_ENV === 'test',
  port: Number(env.PORT) || 4000,
  mongoUri: env.MONGODB_URI || '',
  // Firebase Authentication. Only the project id is needed to verify ID tokens (no service account).
  // Outside production the default is the local emulator's demo project.
  firebaseProjectId: env.FIREBASE_PROJECT_ID || (isProd ? '' : 'demo-ipl-auction'),
  authEmulatorHost: env.FIREBASE_AUTH_EMULATOR_HOST || '',
  clientOrigins: (env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  // A user who signs in with this VERIFIED email address is made an admin. No password is stored.
  adminEmail: (env.ADMIN_EMAIL || '').trim().toLowerCase(),
  memoryDbPath: env.MEMORY_DB_PATH || '.data/mongo',
};
