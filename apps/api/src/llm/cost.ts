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
