import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { pool } from './db';
import { env } from './env';
import { createAuth } from './middleware/auth';
import { dailyLimit } from './middleware/daily-limit';
import { countRecentRequests, recordRequest } from './repo/explain-requests';
import { explain } from './routes/explain';
import { words } from './routes/words';

const app = new Hono();
app.use(secureHeaders());

// Public: health checks and login.
// `live` doesn't touch the database, so the host can poll it without keeping Neon awake.
app.get('/api/live', (c) => c.json({ status: 'ok' }));

app.get('/api/health', async (c) => {
  try {
    await pool.query('select 1');
    return c.json({ status: 'ok', db: 'connected' });
  } catch (err) {
    console.error('Health check failed:', err);
    return c.json({ status: 'error', db: 'disconnected' }, 503);
  }
});

const auth = createAuth({ password: env.appPassword, secure: env.production });
app.route('/api/auth', auth.routes);

// Everything below needs a login
app.use('/api/*', auth.requireLogin);
app.route('/api/words', words);
app.post(
  '/api/explain',
  dailyLimit(env.explainDailyLimit, { count: countRecentRequests, record: recordRequest }),
);
app.route('/api/explain', explain);
app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

// In production this server also serves the built web app, so there is one URL and no CORS
if (env.webDist) app.use(serveStatic({ root: env.webDist }));

const server = serve({ fetch: app.fetch, port: env.port }, (info) => {
  console.log(`API listening on http://localhost:${info.port}`);
  if (!env.appPassword) console.log('Login is off (no APP_PASSWORD)');
});

// The host sends SIGTERM before replacing the server; let open requests finish
process.once('SIGTERM', () => {
  server.close(() => void pool.end().then(() => process.exit(0)));
});
