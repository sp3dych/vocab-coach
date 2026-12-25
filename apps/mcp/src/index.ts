import { fileURLToPath } from 'node:url';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import dotenv from 'dotenv';
import { createDeckApi } from './api';
import { createServer } from './server';

// Same .env as the api. `quiet` matters here: stdout carries the protocol, so nothing else may
// print to it. Log with console.error.
dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const api = createDeckApi({
  url: process.env.VOCAB_API_URL || `http://localhost:${process.env.API_PORT || 3001}`,
  password: process.env.VOCAB_PASSWORD || undefined,
});

serveStdio(() => createServer(api), { onerror: (err) => console.error('MCP error:', err) });
