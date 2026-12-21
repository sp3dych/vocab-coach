import { Hono, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { createToken, isValidToken, safeEqual } from '../lib/session';

const COOKIE = 'vocab_session';
const SESSION_MS = 90 * 24 * 60 * 60 * 1000; // 90 days
const WINDOW_MS = 60 * 1000;
const MAX_FAILURES = 10; // wrong passwords per window, for everyone together

const LoginSchema = z.object({ password: z.string().min(1).max(200) });

type AuthOptions = {
  /** Leave undefined to turn login off (local development). */
  password: string | undefined;
  /** Send the cookie over HTTPS only. */
  secure: boolean;
};

/** One shared password for a single-user app. */
export function createAuth({ password, secure }: AuthOptions) {
  const requireLogin: MiddlewareHandler = async (c, next) => {
    if (password && !isValidToken(password, getCookie(c, COOKIE))) {
      return c.json({ error: 'Login required' }, 401);
    }
    await next();
  };

  // Not per IP: the client's address comes from a header that is easy to fake.
  // Existing sessions keep working while logins are blocked.
  let failures: number[] = [];

  const routes = new Hono();

  routes.post('/login', async (c) => {
    if (!password) return c.body(null, 204);

    const now = Date.now();
    failures = failures.filter((t) => t > now - WINDOW_MS);
    if (failures.length >= MAX_FAILURES) {
      return c.json({ error: 'Too many attempts. Try again in a minute.' }, 429);
    }

    const parsed = LoginSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success || !safeEqual(parsed.data.password, password)) {
      failures.push(now);
      return c.json({ error: 'Wrong password' }, 401);
    }

    setCookie(c, COOKIE, createToken(password, now + SESSION_MS), {
      httpOnly: true, // not readable from JavaScript
      secure,
      sameSite: 'Strict', // other sites can't make requests with it
      path: '/',
      maxAge: SESSION_MS / 1000,
    });
    return c.body(null, 204);
  });

  routes.post('/logout', (c) => {
    deleteCookie(c, COOKIE, { path: '/', secure });
    return c.body(null, 204);
  });

  return { requireLogin, routes };
}
