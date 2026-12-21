import type Anthropic from '@anthropic-ai/sdk';

type Price = {
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
};

/** USD per million tokens: https://docs.claude.com/en/docs/about-claude/pricing */
const PRICES: Record<string, Price> = {
  'claude-sonnet-5-5': {
    input: 2,
    output: 10,
    cacheWrite5m: 2.5,
    cacheWrite1h: 4,
    cacheRead: 0.1,
  },
  // For prompts up to 100K tokens; longer ones cost more
  'claude-haiku-5-5': {
    input: 0.1,
    output: 0.5,
    cacheWrite5m: 0.125,
    cacheWrite1h: 0.2,
    cacheRead: 0.01,
  },
  // The eval grader
  'claude-opus-5-5': {
    input: 4,
    output: 20,
    cacheWrite5m: 5,
    cacheWrite1h: 8,
    cacheRead: 0.2,
  },
};

function getPrice(message: Anthropic.Message): Price {
  const price = PRICES[message.model];
  if (!price) {
    throw new Error(`Unknown model: ${message.model}`);
  }
  return price;
}

/** What the request really cost. With caching on, `input_tokens` is only the uncached part. */
export function getCost(message: Anthropic.Message): number {
  const price = getPrice(message);
  const { usage } = message;

  const cacheWrite1h = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const cacheWrite5m = (usage.cache_creation_input_tokens ?? 0) - cacheWrite1h;

  return (
    (usage.input_tokens * price.input +
      cacheWrite5m * price.cacheWrite5m +
      cacheWrite1h * price.cacheWrite1h +
      (usage.cache_read_input_tokens ?? 0) * price.cacheRead +
      usage.output_tokens * price.output) /
    1_000_000
  );
}

/** What the same request would cost without caching. */
export function getUncachedCost(message: Anthropic.Message): number {
  const price = getPrice(message);
  return (
    (getTotalInputTokens(message) * price.input + message.usage.output_tokens * price.output) /
    1_000_000
  );
}

/** The whole prompt: uncached tokens plus those written to and read from the cache. */
export function getTotalInputTokens({ usage }: Anthropic.Message): number {
  return (
    usage.input_tokens +
    (usage.cache_creation_input_tokens ?? 0) +
    (usage.cache_read_input_tokens ?? 0)
  );
}
