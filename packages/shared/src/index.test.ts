import { describe, expect, it } from 'vitest';
import { ExplainRequestSchema } from './index';

describe('ExplainRequestSchema', () => {
  const valid = { word: 'ephemeral', sentence: 'Fame is ephemeral.', book: 'Some Novel' };

  it('accepts a valid request', () => {
    expect(ExplainRequestSchema.parse(valid)).toEqual(valid);
  });

  it('treats book as optional', () => {
    const { book: _book, ...withoutBook } = valid;
    expect(ExplainRequestSchema.safeParse(withoutBook).success).toBe(true);
  });

  it('rejects an empty or whitespace-only word', () => {
    expect(ExplainRequestSchema.safeParse({ ...valid, word: '' }).success).toBe(false);
    expect(ExplainRequestSchema.safeParse({ ...valid, word: '   ' }).success).toBe(false);
  });

  it('rejects a word longer than 100 characters', () => {
    expect(ExplainRequestSchema.safeParse({ ...valid, word: 'a'.repeat(101) }).success).toBe(false);
  });

  it('rejects a sentence longer than 1000 characters', () => {
    expect(ExplainRequestSchema.safeParse({ ...valid, sentence: 'a'.repeat(1001) }).success).toBe(
      false,
    );
  });

  it('rejects a missing sentence', () => {
    expect(ExplainRequestSchema.safeParse({ word: 'ephemeral' }).success).toBe(false);
  });
});
