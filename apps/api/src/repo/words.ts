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

export async function insertWord(w: NewWord): Promise<WordRow | undefined> {
  const { rows } = await pool.query<WordRow>(
    `INSERT INTO words
       (word, sentence, book, explanation, model, input_tokens, output_tokens, cost_usd)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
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