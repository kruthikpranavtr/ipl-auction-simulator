// Shared helpers for tests that run against the Firebase Emulator Suite.
// `firebase emulators:exec` sets the *_EMULATOR_HOST variables; tests refuse to run without them
// so they can never touch a real Firebase project.
export const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-ipl-auction';

if (!PROJECT_ID.startsWith('demo-')) {
  throw new Error(`Emulator tests must use a demo- project id (got "${PROJECT_ID}").`);
}

export function emulatorHost(varName) {
  const v = process.env[varName];
  if (!v) throw new Error(`${varName} is not set. Run these tests with: npm run test:firebase`);
  const [host, port] = v.split(':');
  return { host, port: Number(port), url: `http://${v}` };
}
