import { z } from 'zod';

/** Body of POST /api/explain. */
export const ExplainRequestSchema = z.object({
  word: z.string().trim().min(1).max(100),
  sentence: z.string().trim().min(1).max(1000),
  book: z.string().trim().optional(),
});

export type ExplainRequest = z.infer<typeof ExplainRequestSchema>;

// TODO(you): define ExplanationSchema — the structured explanation you want Claude to return
// (e.g. definition, part of speech, examples…). Export its inferred type, then replace
// `unknown` in WordRow.explanation below with it.

/**
 * A row of the `words` table as the API returns it (JSON shape).
 * - cost_usd: pg returns `numeric` as a string so no precision is lost.
 * - created_at: timestamptz, serialized as an ISO 8601 string.
 */
export type WordRow = {
  id: string;
  word: string;
  sentence: string;
  book: string | null;
  explanation: unknown;
  model: string;
  input_tokens: number | null;
  output_tokens: number | null;
  cost_usd: string | null;
  created_at: string;
};

export * from './deck';
export * from './explanation';
