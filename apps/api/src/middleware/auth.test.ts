import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { createToken, isValidToken } from '../lib/session';
import { createAuth } from './auth';

const PASSWORD = 'correct horse battery';

function makeApp(password: string | undefined = PASSWORD) {
  const auth = createAuth({ password, secure: true });
  const app = new Hono();
  app.route('/api/auth', auth.routes);
  app.use('/api/*', auth.requireLogin);
  app.get('/api/words', (c) => c.json(['secret']));
  return app;
}

const login = (app: Hono, password: unknown) =>
  app.request('/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) });

const getWords = (app: Hono, cookie?: string) =>
  app.request('/api/words', { headers: cookie ? { Cookie: cookie } : {} });

describe('login', () => {
  it('blocks requests without a session', async () => {
    expect((await getWords(makeApp())).status).toBe(401);
    expect((await getWords(makeApp(), 'vocab_session=fake')).status).toBe(401);
  });

  it('lets a logged-in browser through, with a safe cookie', async () => {
    const app = makeApp();
    const res = await login(app, PASSWORD);
    expect(res.status).toBe(204);
    const header = res.headers.get('set-cookie')!;
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict']) expect(header).toContain(flag);
    expect((await getWords(app, header.split(';')[0])).status).toBe(200);
  });

  it.each(['wrong', '', undefined, 1])('rejects the password %j', async (password) => {
    const res = await login(makeApp(), password);
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('blocks guessing after 10 wrong passwords', async () => {
    const app = makeApp();
    for (let i = 0; i < 10; i++) expect((await login(app, 'wrong')).status).toBe(401);
    expect((await login(app, PASSWORD)).status).toBe(429);
  });

  it('is off without a password', async () => {
    const auth = createAuth({ password: undefined, secure: false });
    const app = new Hono();
    app.use('/api/*', auth.requireLogin);
    app.get('/api/words', (c) => c.json([]));
    expect((await getWords(app)).status).toBe(200);
  });
});

describe('session token', () => {
  const now = 1_000_000;

  it('is valid until it expires', () => {
    const token = createToken(PASSWORD, now + 1);
    expect(isValidToken(PASSWORD, token, now)).toBe(true);
    expect(isValidToken(PASSWORD, token, now + 1)).toBe(false);
  });

  it('stops working when the password changes or the expiry is edited', () => {
    const token = createToken(PASSWORD, now + 1);
    expect(isValidToken('another password', token, now)).toBe(false);
    expect(isValidToken(PASSWORD, token.replace(/^\d+/, '9999999999999'), now)).toBe(false);
  });

  it.each([undefined, '', '.', 'abc', '1.2.3'])('rejects %j', (token) => {
    expect(isValidToken(PASSWORD, token, now)).toBe(false);
  });
});
