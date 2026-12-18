import { Hono } from 'hono';
import { ExplainRequestSchema } from '@vocab-coach/shared';

export const explain = new Hono();

explain.post('/', async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  const parsed = ExplainRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid request', issues: parsed.error.issues }, 400);
  }

  // TODO(you): implement the explanation — this is the hand-written Claude API part.
  //   1. Ask the model (CLAUDE_MODEL) to explain parsed.data.word as used in parsed.data.sentence
  //      (and parsed.data.book, if given). Put that code in src/llm/.
  //   2. Validate the model's output against your ExplanationSchema (packages/shared).
  //   3. Insert a row into `words` (explanation, model, token usage, cost) and return it.
  //   4. Optional: stream the response to the client instead of waiting for the full result.
  return c.json({ error: 'Not implemented' }, 501);
});
