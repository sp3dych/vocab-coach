import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// One .env at the repo root is shared by the api, the web app and scripts/.
// In production there is no .env file; deploy/compose.yml sets the variables.
dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const production = process.env.NODE_ENV === 'production';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var ${name} (see .env.example)`);
  return value;
}

/** Login is off without a password, so production must not start without one. */
function appPassword(): string | undefined {
  const password = process.env.APP_PASSWORD || undefined;
  if (production && (!password || password.length < 16)) {
    throw new Error('APP_PASSWORD must be set to at least 16 characters in production');
  }
  return password;
}

function positiveInt(name: string, fallback: number): number {
  const value = Number(process.env[name] || fallback);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
  return value;
}

if (production) required('ANTHROPIC_API_KEY'); // fail at startup, not on the first request

export const env = {
  production,
  databaseUrl: required('DATABASE_URL'),
  /** The production setup (deploy/compose.yml) sets PORT. */
  port: Number(process.env.PORT || process.env.API_PORT || 3001),
  appPassword: appPassword(),
  explainDailyLimit: positiveInt('EXPLAIN_DAILY_LIMIT', 50),
  /** Folder with the built web app. Unset in development, where Vite serves it. */
  webDist: process.env.WEB_DIST || undefined,
};
