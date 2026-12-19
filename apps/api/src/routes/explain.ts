import { Hono } from 'hono';
import { ExplainRequestSchema } from '@vocab-coach/shared';
import { explainWord, explanationStream } from '../llm/explain';
import { insertWord } from '../repo/words';
import { getCost } from '../llm/cost';
import { streamSSE } from 'hono/streaming';
import { TruncatedResponseError } from '../llm/errors';

export const explain = new Hono();

explain.post('/', async (c) => {
  // 1. Validate input BEFORE starting the stream, so a bad request gets a normal 400
  const parsed = ExplainRequestSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const { word, sentence, book } = parsed.data;

  return streamSSE(c, async (sse) => {
    try {
      const { card, message, warnings } = await explanationStream(word, sentence, {
        signal: c.req.raw.signal, // browser closes the tab → Claude request is cancelled
        onPartial: (partial) => {
          void sse.writeSSE({ event: 'partial', data: JSON.stringify(partial) });
        },
      });

      const row = await insertWord({
        word,
        sentence,
        book,
        explanation: card,
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5',
        inputTokens: message.usage?.input_tokens ?? 0,
        outputTokens: message.usage?.output_tokens ?? 0,
        costUsd: getCost(message),
      });

      await sse.writeSSE({ event: 'done', data: JSON.stringify(row) });
    } catch (err) {
      // 3. Errors after the stream starts can't change the HTTP status (it's already 200)
      const message =
        err instanceof TruncatedResponseError
          ? 'The explanation was too long. Please try again.'
          : 'Something went wrong.';
      console.error(err);
      await sse.writeSSE({ event: 'error', data: JSON.stringify({ message }) });
    }
  });
});