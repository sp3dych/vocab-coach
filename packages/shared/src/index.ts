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
export const WordRowSchema = z.object({
  id: z.string(),
  word: z.string(),
  sentence: z.string(),
  book: z.string().nullable(),
  explanation: z.unknown(),
  model: z.string(),
  input_tokens: z.number().nullable(),
  output_tokens: z.number().nullable(),
  cost_usd: z.string().nullable(),
  created_at: z.string(),
});

export type WordRow = z.infer<typeof WordRowSchema>;

export * from './deck';
export * from './explanation';
