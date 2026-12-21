import { Hono } from 'hono';
import { expect, it } from 'vitest';
import { dailyLimit } from './daily-limit';

it('lets `limit` requests through, then answers 429 without recording more', async () => {
  let used = 0;
  let handled = 0;
  const app = new Hono();
  app.post(
    '/explain',
    dailyLimit(2, {
      count: () => Promise.resolve(used),
      record: () => {
        used++;
        return Promise.resolve();
      },
    }),
    (c) => {
      handled++;
      return c.text('ok');
    },
  );

  const statuses = [];
  for (let i = 0; i < 4; i++) {
    statuses.push((await app.request('/explain', { method: 'POST' })).status);
  }
  expect(statuses).toEqual([200, 200, 429, 429]);
  expect([used, handled]).toEqual([2, 2]);
});
