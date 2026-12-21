import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { getCost, getTotalInputTokens, getUncachedCost } from './cost';

const M = 1_000_000;

function message(usage: Partial<Anthropic.Usage>, model = 'claude-sonnet-5-5') {
  return {
    model,
    usage: {
      input_tokens: 0,
      output_tokens: 0,
      cache_creation: null,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      ...usage,
    },
  } as Anthropic.Message;
}

describe('getCost', () => {
  it('prices input and output when nothing is cached', () => {
    expect(getCost(message({ input_tokens: M, output_tokens: M }))).toBeCloseTo(12);
  });

  it('prices cache reads and 5-minute writes', () => {
    expect(getCost(message({ cache_read_input_tokens: M }))).toBeCloseTo(0.1);
    expect(getCost(message({ cache_creation_input_tokens: M }))).toBeCloseTo(2.5);
  });

  it('prices 1-hour writes apart from 5-minute ones', () => {
    const usage = {
      cache_creation_input_tokens: 2 * M,
      cache_creation: { ephemeral_5m_input_tokens: M, ephemeral_1h_input_tokens: M },
    };
    expect(getCost(message(usage))).toBeCloseTo(2.5 + 4);
  });

  it('throws for a model without a price', () => {
    expect(() => getCost(message({}, 'claude-unknown'))).toThrow('Unknown model');
  });
});

it('counts cached tokens in the total input and prices them as normal input when uncached', () => {
  const m = message({
    input_tokens: 40,
    cache_creation_input_tokens: 60,
    cache_read_input_tokens: 900,
    output_tokens: 100,
  });
  expect(getTotalInputTokens(m)).toBe(1000);
  expect(getUncachedCost(m)).toBeCloseTo((1000 * 2 + 100 * 10) / M, 10);
});
