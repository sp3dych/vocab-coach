import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDeckApi } from './api';

const URL_ = 'https://vocab.test';

/** A stand-in for the real API: login sets a cookie, and /api/words needs it. */
function fakeApi({ password = 'secret' } = {}) {
  const calls: string[] = [];
  let session = 1;
  const fetchMock = vi.fn((url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push(path);
    if (path === '/api/auth/login') {
      const body = JSON.parse(init.body as string) as { password: string };
      if (body.password !== password) return Promise.resolve(Response.json({}, { status: 401 }));
      const headers = { 'Set-Cookie': `vocab_session=${session}; Path=/; HttpOnly` };
      return Promise.resolve(new Response(null, { status: 204, headers }));
    }
    const loggedIn = new Headers(init.headers).get('cookie') === `vocab_session=${session}`;
    return Promise.resolve(Response.json([], { status: loggedIn ? 200 : 401 }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, expireSession: () => session++ };
}

afterEach(() => vi.unstubAllGlobals());

describe('createDeckApi', () => {
  it('logs in once, and again when the session expires', async () => {
    const { calls, expireSession } = fakeApi();
    const api = createDeckApi({ url: URL_, password: 'secret' });

    expect(await api.getWords()).toEqual([]);
    await api.getWords();
    expect(calls).toEqual(['/api/words', '/api/auth/login', '/api/words', '/api/words']);

    expireSession();
    expect(await api.getWords()).toEqual([]);
  });

  it('says what to fix when the password is missing or wrong', async () => {
    fakeApi();
    await expect(createDeckApi({ url: URL_, password: undefined }).getWords()).rejects.toThrow(
      'Set VOCAB_PASSWORD',
    );
    await expect(createDeckApi({ url: URL_, password: 'nope' }).getWords()).rejects.toThrow(
      'Wrong password',
    );
  });

  it('says when the API is not reachable', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('fetch failed')));
    await expect(createDeckApi({ url: URL_, password: undefined }).getWords()).rejects.toThrow(
      'Could not reach the Vocab Coach API at https://vocab.test',
    );
  });

  it.each([
    ['a web page', () => new Response('<!doctype html>')],
    ['other JSON', () => Response.json({ status: 'ok' })],
    ['rows of another shape', () => Response.json([{ id: 1 }])],
  ])('says to check the address when it answers with %s', async (_name, respond) => {
    vi.stubGlobal('fetch', () => Promise.resolve(respond()));
    await expect(createDeckApi({ url: URL_, password: undefined }).getWords()).rejects.toThrow(
      'Check VOCAB_API_URL',
    );
  });

  it('sends the password over https or to this machine only', () => {
    const create = (url: string) => () => createDeckApi({ url, password: 'secret' });
    expect(create('http://vocab.test')).toThrow('https');
    expect(create('http://localhost:3001')).not.toThrow();
  });
});
