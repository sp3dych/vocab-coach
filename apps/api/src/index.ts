import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { pool } from './db';
import { env } from './env';
import { explain } from './routes/explain';
import { words } from './routes/words';

const app = new Hono();

app.use('/api/*', cors({ origin: env.webOrigin }));

app.get('/api/health', async (c) => {
  try {
    await pool.query('select 1');
    return c.json({ status: 'ok', db: 'connected' });
  } catch (err) {
    console.error('Health check failed:', err);
    return c.json({ status: 'error', db: 'disconnected' }, 503);
  }
});

app.route('/api/words', words);
app.route('/api/explain', explain);

serve({ fetch: app.fetch, port: env.apiPort }, (info) => {
  console.log(`API listening on http://localhost:${info.port}`);
});
