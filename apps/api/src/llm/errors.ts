// apps/api/src/llm/errors.ts
import type Anthropic from '@anthropic-ai/sdk';

export class TruncatedResponseError extends Error {
  constructor(public readonly response: Anthropic.Message) {
    super(`Response truncated at max_tokens (${response.usage.output_tokens} output tokens)`);
    this.name = 'TruncatedResponseError';
  }
}
