import { describe, expect, it } from 'vitest';
import type { WordRow } from '@vocab-coach/shared';
import { groupByWord, learnedForm, matchesQuery, SavedExplanationSchema } from './deck';

let n = 0;
function row(word: string, created_at: string, extra: Partial<WordRow> = {}): WordRow {
  return {
    id: String(++n),
    word,
    sentence: `A sentence with ${word}.`,
    book: null,
    explanation: { meaning: `meaning of ${word}` },
    model: 'test',
    input_tokens: null,
    output_tokens: null,
    cost_usd: null,
    created_at,
    ...extra,
  };
}

describe('groupByWord', () => {
  it('groups case-insensitively, newest group and newest row first', () => {
    const rows = [
      row('drawer', '2026-12-19T10:00:00.000Z'),
      row('incredible', '2026-12-19T09:00:00.000Z'),
      row('Incredible', '2026-12-19T11:00:00.000Z'),
      row(' incredible ', '2026-12-19T08:00:00.000Z'),
    ];
    const groups = groupByWord(rows);

    expect(groups.map((g) => [g.key, g.rows.length])).toEqual([
      ['incredible', 3],
      ['drawer', 1],
    ]);
    expect(groups[0]!.word).toBe('Incredible');
    expect(groups[0]!.rows.map((r) => r.created_at)).toEqual([
      '2026-12-19T11:00:00.000Z',
      '2026-12-19T09:00:00.000Z',
      '2026-12-19T08:00:00.000Z',
    ]);
  });

  it('groups different forms under one dictionary form', () => {
    const groups = groupByWord([
      row('ran', '2026-12-19T09:00:00.000Z', { explanation: { dictionaryForm: 'run' } }),
      row('running', '2026-12-19T10:00:00.000Z', { explanation: { dictionaryForm: 'Run' } }),
      row('run', '2026-12-19T08:00:00.000Z'), // saved before dictionaryForm existed
    ]);
    expect(groups.map((g) => [g.key, g.word, g.rows.length])).toEqual([['run', 'Run', 3]]);
  });

  it('returns no groups for no rows', () => {
    expect(groupByWord([])).toEqual([]);
  });
});

describe('learnedForm', () => {
  it.each([null, {}, { dictionaryForm: ' ' }, { dictionaryForm: 1 }])(
    'falls back to the word for %j',
    (explanation) => {
      expect(learnedForm({ word: 'ran', explanation })).toBe('ran');
    },
  );
});

describe('SavedExplanationSchema', () => {
  const old = {
    meaning: 'm',
    construction: null,
    commonUsage: 'c',
    memoryTip: 't',
    example: 'e',
    formality: 'neutral',
    level: 'B1',
  };

  it('accepts cards saved before seenBefore and dictionaryForm existed', () => {
    expect(SavedExplanationSchema.safeParse(old).success).toBe(true);
  });

  it('still rejects cards missing other fields', () => {
    expect(SavedExplanationSchema.safeParse({ ...old, meaning: undefined }).success).toBe(false);
  });
});

describe('matchesQuery', () => {
  const r = row('get diluted', '2026-12-19T10:00:00.000Z', {
    sentence: 'The signal can get diluted in a long prompt.',
    book: 'Claude course',
    explanation: { meaning: 'become weaker' },
  });

  it('matches every row for an empty query', () => {
    expect(matchesQuery(r, '  ')).toBe(true);
  });

  it.each(['DILUTED', 'long prompt', 'claude', 'weaker'])('matches %j', (q) => {
    expect(matchesQuery(r, q)).toBe(true);
  });

  it('matches the dictionary form', () => {
    const took = row('took after', '2026-12-19T10:00:00.000Z', {
      explanation: { dictionaryForm: 'take after' },
    });
    expect(matchesQuery(took, 'take')).toBe(true);
  });

  it('does not match unrelated text', () => {
    expect(matchesQuery(r, 'drawer')).toBe(false);
  });

  it('copes with an explanation that has no meaning', () => {
    expect(matchesQuery({ ...r, explanation: null }, 'weaker')).toBe(false);
  });
});
