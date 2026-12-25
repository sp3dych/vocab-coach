import { WordRowSchema, type WordRow } from '@vocab-coach/shared';

const TIMEOUT_MS = 10_000;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

type DeckApiOptions = {
  /** Where the API runs, e.g. http://localhost:3001. */
  url: string;
  /** The web app's password. Leave undefined when login is off (local development). */
  password: string | undefined;
};

export type DeckApi = {
  /** The saved cards, newest first (the API returns at most 500). */
  getWords: () => Promise<WordRow[]>;
};

/**
 * Reads the deck over HTTP, like the web app does: only the API touches the database.
 * Error messages are written for the person in the chat, because the MCP client shows them.
 */
export function createDeckApi({ url, password }: DeckApiOptions): DeckApi {
  const { origin, protocol, hostname } = new URL(url);
  if (password && protocol !== 'https:' && !LOCAL_HOSTS.includes(hostname)) {
    throw new Error('VOCAB_API_URL must use https, or the password would be sent unencrypted');
  }

  let cookie: string | undefined;

  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await fetch(origin + path, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (cause) {
      throw new Error(`Could not reach the Vocab Coach API at ${origin}. Is it running?`, {
        cause,
      });
    }
  }

  async function login(): Promise<void> {
    if (!password) throw new Error('The Vocab Coach API needs a login. Set VOCAB_PASSWORD.');
    const res = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (res.status === 401) throw new Error('Wrong password. Check VOCAB_PASSWORD.');
    if (!res.ok) throw new Error(`Vocab Coach login failed with status ${res.status}.`);
    cookie = res.headers
      .getSetCookie()
      .map((header) => header.split(';')[0])
      .join('; ');
  }

  const fetchWords = () => request('/api/words', { headers: cookie ? { Cookie: cookie } : {} });

  return {
    async getWords() {
      let res = await fetchWords();
      if (res.status === 401) {
        // First call, or the session expired
        await login();
        res = await fetchWords();
      }
      if (!res.ok) throw new Error(`The Vocab Coach API answered with status ${res.status}.`);
      // A wrong address can still answer 200, e.g. with a web page
      const body: unknown = await res.json().catch(() => null);
      const parsed = WordRowSchema.array().safeParse(body);
      if (!parsed.success) {
        throw new Error(`${origin} did not answer like the Vocab Coach API. Check VOCAB_API_URL.`, {
          cause: parsed.error,
        });
      }
      return parsed.data;
    },
  };
}
