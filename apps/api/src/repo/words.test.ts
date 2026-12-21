import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Runs against the local Postgres, but never touches the deck: a temporary `words` table hides
// the real one. It exists only on its own connection, so the pool is limited to one.
dotenv.config({ path: fileURLToPath(new URL('../../../../.env', import.meta.url)), quiet: true });
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  idleTimeoutMillis: 0,
  connectionTimeoutMillis: 2000,
});
vi.doMock('../db', () => ({ pool }));
const { findEarlierEncounters } = await import('./words');

const available = await pool.query('select 1 from words limit 1').then(
  () => true,
  () => false,
);
if (!available) console.warn('Skipping database tests: run `pnpm db:up` and `pnpm db:migrate`');

afterAll(() => pool.end());

describe.skipIf(!available)('findEarlierEncounters', () => {
  beforeAll(() => pool.query('create temp table words (like public.words including all)'));
  beforeEach(() => pool.query('truncate pg_temp.words'));

  /** Adds a card saved `daysAgo` days ago. */
  async function save(word: string, dictionaryForm: string, sentence: string, daysAgo = 1) {
    await pool.query(
      `insert into pg_temp.words (word, sentence, book, explanation, model, created_at)
       values ($1, $2, 'Dune', $3, 'test', now() - make_interval(days => $4))`,
      [word, sentence, JSON.stringify({ dictionaryForm }), daysAgo],
    );
  }

  const sentences = async (word: string, sentence = 'A new sentence.', limit?: number) =>
    (await findEarlierEncounters(word, sentence, limit)).map((e) => e.sentence);

  it('returns an empty list for a new word', async () => {
    await save('brittle', 'brittle', 'The pages were brittle.');
    expect(await sentences('reluctant')).toEqual([]);
  });

  it('returns the sentence, book and date', async () => {
    await save('brittle', 'brittle', 'The pages were brittle.');
    const [encounter] = await findEarlierEncounters('brittle', 'A new sentence.');
    expect(encounter).toMatchObject({ sentence: 'The pages were brittle.', book: 'Dune' });
    expect(encounter?.created_at).toBeTruthy();
  });

  it('ignores case and also matches the dictionary form', async () => {
    await save('took after', 'take after', 'She took after her aunt.');
    expect(await sentences('Took After')).toEqual(['She took after her aunt.']);
    expect(await sentences('Take after')).toEqual(['She took after her aunt.']);
  });

  it('leaves out the sentence being explained', async () => {
    await save('brittle', 'brittle', 'The pages were brittle.');
    await save('brittle', 'brittle', 'Brittle bones break easily.');
    expect(await sentences('brittle', 'The pages were brittle.')).toEqual([
      'Brittle bones break easily.',
    ]);
  });

  it('returns the newest first, up to the limit', async () => {
    await save('brittle', 'brittle', 'Oldest.', 3);
    await save('brittle', 'brittle', 'Newest.', 1);
    await save('brittle', 'brittle', 'Middle.', 2);
    expect(await sentences('brittle', 'A new sentence.', 2)).toEqual(['Newest.', 'Middle.']);
  });
});
