import type Anthropic from '@anthropic-ai/sdk';

const PRICES: Record<string, { input: number; output: number }> = {
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-opus-5-5': { input: 4, output: 20 }, // the eval grader
};

export function getCost(message: Anthropic.Message): number {
  const price = PRICES[message.model];
  if (!price) {
    throw new Error(`Unknown model: ${message.model}`);
  }

  const { input_tokens: inputTokens, output_tokens: outputTokens } = message.usage;

  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}

/** Cost of a whole tool-use loop: every turn is billed, not just the last one. */
export function getTurnsCost(turns: Anthropic.Message[]): number {
  return turns.reduce((sum, message) => sum + getCost(message), 0);
}

/** Input/output tokens summed over every turn of a tool-use loop. */
export function sumUsage(turns: Anthropic.Message[]): {
  inputTokens: number;
  outputTokens: number;
} {
  return turns.reduce(
    (acc, message) => ({
      inputTokens: acc.inputTokens + (message.usage?.input_tokens ?? 0),
      outputTokens: acc.outputTokens + (message.usage?.output_tokens ?? 0),
    }),
    { inputTokens: 0, outputTokens: 0 },
  );
}
