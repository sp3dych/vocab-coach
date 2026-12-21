import { getCost, getTotalInputTokens, getUncachedCost } from '../llm/cost';
import { explainWord } from '../llm/explain';
import type { Case } from './cases';
import type { Generation } from './types';

/**
 * One explanation card for an eval case.
 *
 * Uses `explainWord`: the same system prompt and schema as production, but no streaming
 * and no deck lookup. So nothing touches the DB, the deck can't change the result, and
 * `seenBefore` should come back null.
 *
 * The model comes from CLAUDE_MODEL (read by explain.ts), so
 * `CLAUDE_MODEL=claude-haiku-5-5 pnpm eval` switches it.
 *
 * Throws on truncation or unparsable output (explainWord does); the runner records it per case.
 */
export async function generateCard(c: Case): Promise<Generation> {
  const { card, response } = await explainWord(c.word, c.sentence);

  return {
    card,
    model: response.model, // what actually answered, not what was asked for
    inputTokens: getTotalInputTokens(response),
    outputTokens: response.usage.output_tokens,
    costUsd: getCost(response),
    uncachedCostUsd: getUncachedCost(response),
  };
}
