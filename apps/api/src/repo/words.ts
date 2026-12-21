// apps/api/src/repo/words.ts
import type { Explanation, WordRow } from '@vocab-coach/shared';
import { pool } from '../db';

type NewWord = {
  word: string;
  sentence: string;
  book?: string;
  explanation: Explanation;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
};

/**
 * Saves an explained word. One row per (word, sentence): looking up the same word in the same
 * sentence again replaces that row with the new explanation and moves it to the top of the deck
 * (created_at = now), keeping its id. Word matches case-insensitively, sentence exactly.
 */
export async function saveWord(w: NewWord): Promise<WordRow | undefined> {
  const { rows } = await pool.query<WordRow>(
    `INSERT INTO words
       (word, sentence, book, explanation, model, input_tokens, output_tokens, cost_usd)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (lower(word), sentence) DO UPDATE SET
       word          = EXCLUDED.word,
       book          = COALESCE(EXCLUDED.book, words.book),
       explanation   = EXCLUDED.explanation,
       model         = EXCLUDED.model,
       input_tokens  = EXCLUDED.input_tokens,
       output_tokens = EXCLUDED.output_tokens,
       cost_usd      = EXCLUDED.cost_usd,
       created_at    = now()
     RETURNING *`,
    [
      w.word,
      w.sentence,
      w.book ?? null,
      JSON.stringify(w.explanation), // jsonb column
      w.model,
      w.inputTokens,
      w.outputTokens,
      w.costUsd,
    ],
  );

  return rows[0];
}

/**
 * Earlier encounters, newest first. Matches the word as it was typed or its dictionary form,
 * so "take after" also finds a card saved from "took after".
 */
export async function findWord(word: string) {
  const { rows } = await pool.query<{ sentence: string; book: string | null; created_at: Date }>(
    `SELECT sentence, book, created_at
       FROM words
      WHERE lower(word) = lower($1)
         OR lower(explanation->>'dictionaryForm') = lower($1)
      ORDER BY created_at DESC
      LIMIT 5`,
    [word],
  );
  return rows;
}

/** An earlier sentence in which the learner met a word. */
export type Encounter = Pick<WordRow, 'sentence' | 'book' | 'created_at'>;

/**
 * Where the learner met `word` before, newest first, for one explanation of `sentence`.
 * Matches like findWord, but leaves out `sentence` itself: explaining the same sentence again
 * replaces its card, so it isn't an earlier encounter.
 */
export async function findEarlierEncounters(
  word: string,
  sentence: string,
  limit = 5,
): Promise<Encounter[]> {
  const { rows } = await pool.query<Encounter>(
    `SELECT sentence, book, created_at
       FROM words
      WHERE (lower(word) = lower($1) OR lower(explanation->>'dictionaryForm') = lower($1))
        AND sentence <> $2
      ORDER BY created_at DESC
      LIMIT $3`,
    [word, sentence, limit],
  );
  return rows;
}
