import type { MiddlewareHandler } from 'hono';

type Usage = {
  /** Requests in the last 24 hours. */
  count: () => Promise<number>;
  record: () => Promise<void>;
};

/**
 * At most `limit` requests in any 24 hours, to cap what a bug or a leaked password can cost.
 * A second line of defence: the spend limit in the Claude Console is the hard one.
 */
export function dailyLimit(limit: number, usage: Usage): MiddlewareHandler {
  return async (c, next) => {
    if ((await usage.count()) >= limit) {
      return c.json({ error: `Daily limit of ${limit} explanations reached` }, 429);
    }
    await usage.record(); // before the work: failed and cancelled requests can cost money too
    await next();
  };
}
