import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// One .env at the repo root is shared by the api, the web app and scripts/.
dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var ${name} (see .env.example)`);
  return value;
}

export const env = {
  databaseUrl: required('DATABASE_URL'),
  apiPort: Number(process.env.API_PORT ?? 3001),
  webOrigin: process.env.WEB_ORIGIN ?? 'http://localhost:5173',
};
