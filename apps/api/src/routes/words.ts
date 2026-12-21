import { Hono } from 'hono';
import type { WordRow } from '@vocab-coach/shared';
import { pool } from '../db';

export const words = new Hono();

words.get('/', async (c) => {
  const { rows } = await pool.query<WordRow>(
    `select id, word, sentence, book, explanation, model,
            input_tokens, output_tokens, cost_usd, created_at
       from words
      order by created_at desc
      limit 500`, // the web app groups and searches these client-side
  );
  return c.json(rows);
});
