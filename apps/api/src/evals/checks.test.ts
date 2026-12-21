import { describe, expect, it } from 'vitest';
import type { Explanation } from '@vocab-coach/shared';
import { CaseSchema, CasesSchema, loadCases, type Case } from './cases';
import { codeChecks, countSentences, mentions } from './checks';

function card(extra: Partial<Explanation> = {}): Explanation {
  return {
    meaning: 'The land along the side of a river.',
    construction: null,
    commonUsage: 'Usually a bank is a place that keeps your money.',
    memoryTip: 'Picture a picnic by the water.',
    example: 'We walked along the bank after lunch.',
    formality: 'neutral',
    dictionaryForm: 'bank',
    level: 'B1',
    seenBefore: null,
    ...extra,
  };
}

/** Builds a case through the schema, so defaults (seenBefore: 'null') apply. */
function makeCase(expect: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): Case {
  return CaseSchema.parse({
    id: 'test-case',
    set: 'dev',
    word: 'bank',
    sentence: 'They had a picnic on the bank of the river.',
    reference: 'bank = side of a river',
    expect,
    ...extra,
  });
}

describe('mentions', () => {
  it('matches whole words only, ignoring case', () => {
    expect(mentions('She is still ill.', 'ill')).toBe(true);
    expect(mentions('She will come.', 'ill')).toBe(false);
    expect(mentions('If I had known', 'if i had known')).toBe(true);
  });

  it('handles apostrophes and regex characters in phrases', () => {
    expect(mentions("If I'd known, I'd have come.", "if I'd known")).toBe(true);
    expect(mentions('a+b = c', 'a+b')).toBe(true); // "+" is escaped, not a regex operator
    expect(mentions('aab', 'a+b')).toBe(false);
  });

  it('treats curly and straight apostrophes as the same', () => {
    expect(mentions('That ain’t right.', "ain't")).toBe(true);
    expect(mentions("That ain't right.", 'ain’t')).toBe(true);
  });

  it('works for phrases that start or end with punctuation', () => {
    expect(mentions("'Tis the season.", "'tis")).toBe(true);
    expect(mentions('This is it.', "'tis")).toBe(false);
  });

  it('uses letters beyond ASCII as word characters', () => {
    expect(mentions('a café nearby', 'café')).toBe(true);
    expect(mentions('cafés', 'café')).toBe(false);
  });
});

describe('countSentences', () => {
  it('counts sentences', () => {
    expect(countSentences('One. Two! Three?')).toBe(3);
    expect(countSentences('No full stop at the end')).toBe(1);
    expect(countSentences('')).toBe(0);
  });

  it('ignores common abbreviations', () => {
    expect(countSentences('Something unpleasant, e.g. a dentist visit.')).toBe(1);
  });

  it('counts a sentence that ends inside quotes', () => {
    expect(countSentences('It means "tolerate." Use it for annoying things.')).toBe(2);
  });
});

describe('codeChecks', () => {
  it('passes a good card', () => {
    const results = codeChecks(card(), makeCase({ construction: 'null', formality: ['neutral'] }));
    expect(results).toEqual({
      exampleUsesWord: true,
      exampleIsNew: true,
      seenBefore: true,
      meaningLength: true,
      construction: true,
      formality: true,
    });
  });

  it('leaves out checks the case does not ask for', () => {
    const results = codeChecks(card(), makeCase());
    expect(Object.keys(results).sort()).toEqual([
      'exampleIsNew',
      'exampleUsesWord',
      'meaningLength',
      'seenBefore',
    ]);
  });

  describe('example', () => {
    it('fails when the example does not use the word', () => {
      const results = codeChecks(card({ example: 'We sat by the river.' }), makeCase());
      expect(results.exampleUsesWord).toBe(false);
    });

    it('accepts any of exampleForms', () => {
      const c = makeCase(
        { exampleForms: ['take after', 'takes after', 'took after'] },
        { word: 'took after', sentence: 'She took after her mother.' },
      );
      expect(codeChecks(card({ example: 'He takes after his dad.' }), c).exampleUsesWord).toBe(
        true,
      );
    });

    it('skips the word check when exampleForms is null', () => {
      const results = codeChecks(card(), makeCase({ exampleForms: null }));
      expect(results).not.toHaveProperty('exampleUsesWord');
    });

    it('fails when the example repeats the input sentence', () => {
      const results = codeChecks(
        card({ example: 'They had a picnic on the BANK of the river!' }),
        makeCase(),
      );
      expect(results.exampleIsNew).toBe(false);
    });
  });

  describe('seenBefore', () => {
    it('fails when seenBefore is filled but the deck is empty', () => {
      const results = codeChecks(card({ seenBefore: 'You saw this last week.' }), makeCase());
      expect(results.seenBefore).toBe(false);
    });

    it("passes a filled seenBefore when the case expects 'required'", () => {
      const results = codeChecks(
        card({ seenBefore: 'You saw this last week.' }),
        makeCase({ seenBefore: 'required' }),
      );
      expect(results.seenBefore).toBe(true);
    });
  });

  it('fails a meaning longer than two sentences', () => {
    const results = codeChecks(card({ meaning: 'One. Two. Three.' }), makeCase());
    expect(results.meaningLength).toBe(false);
  });

  describe('construction', () => {
    it("fails 'required' when construction is null or empty", () => {
      const c = makeCase({ construction: 'required' });
      expect(codeChecks(card({ construction: null }), c).construction).toBe(false);
      expect(codeChecks(card({ construction: '' }), c).construction).toBe(false);
      expect(codeChecks(card({ construction: 'X as it may seem' }), c).construction).toBe(true);
    });

    it("fails 'null' when a construction is invented", () => {
      const c = makeCase({ construction: 'null' });
      expect(codeChecks(card({ construction: 'on the bank of' }), c).construction).toBe(false);
    });
  });

  it('checks formality and level against the allowed sets', () => {
    const c = makeCase({ formality: ['formal', 'literary'], level: ['C1', 'C2'] });
    const results = codeChecks(card({ formality: 'neutral', level: 'C1' }), c);
    expect(results.formality).toBe(false);
    expect(results.level).toBe(true);
  });

  describe('mention rules', () => {
    it('needs one phrase from every group', () => {
      const c = makeCase({ mustMentionAny: [['river', 'shore'], ['money']] });
      expect(codeChecks(card(), c).mustMention).toBe(true);
      const c2 = makeCase({ mustMentionAny: [['river'], ['dog']] });
      expect(codeChecks(card(), c2).mustMention).toBe(false);
    });

    it('searches free-text fields only, not formality or level', () => {
      const c = makeCase({ mustMentionAny: [['neutral']] });
      expect(codeChecks(card(), c).mustMention).toBe(false);
    });

    it('fails mustNotMention when a phrase appears', () => {
      const c = makeCase({ mustNotMention: ['hello'] });
      expect(codeChecks(card({ memoryTip: 'Say hello.' }), c).mustNotMention).toBe(false);
      expect(codeChecks(card(), c).mustNotMention).toBe(true);
    });

    it('limits field rules to that field', () => {
      const c = makeCase({
        fields: {
          meaning: { mustMentionAny: [['river']], mustNotMention: ['money'] },
          commonUsage: { mustMentionAny: [['money']] },
        },
      });
      expect(codeChecks(card(), c)).toMatchObject({
        'meaning.mustMention': true,
        'meaning.mustNotMention': true,
        'commonUsage.mustMention': true,
      });

      // Right words, wrong fields: the sense is swapped
      const swapped = card({
        meaning: 'A place that keeps your money.',
        commonUsage: 'It can also mean the side of a river.',
      });
      expect(codeChecks(swapped, c)).toMatchObject({
        'meaning.mustMention': false,
        'meaning.mustNotMention': false,
        'commonUsage.mustMention': false,
      });
    });

    it('treats a null field as empty text', () => {
      const c = makeCase({ fields: { construction: { mustMentionAny: [['as']] } } });
      expect(codeChecks(card({ construction: null }), c)['construction.mustMention']).toBe(false);
    });
  });
});

describe('cases', () => {
  it('cases.json is valid', () => {
    const cases = loadCases();
    expect(cases.length).toBeGreaterThan(0);
    expect(cases.some((c) => c.set === 'dev')).toBe(true);
    expect(cases.some((c) => c.set === 'holdout')).toBe(true);
  });

  it('rejects unknown keys, so a typo cannot silently skip a check', () => {
    expect(() => makeCase({ mustMentonAny: [['x']] })).toThrow();
  });

  it('rejects a formality value the schema does not have', () => {
    expect(() => makeCase({ formality: ['casual'] })).toThrow();
  });

  it('rejects duplicate ids', () => {
    const base = { set: 'dev', word: 'a', sentence: 'a', reference: 'a', expect: {} };
    const result = CasesSchema.safeParse([
      { id: 'same', ...base },
      { id: 'same', ...base },
    ]);
    expect(result.success).toBe(false);
  });
});

describe('dictionaryForm check', () => {
  const c = makeCase({ dictionaryForm: ['take after'] });
  const check = (dictionaryForm: string) => codeChecks(card({ dictionaryForm }), c).dictionaryForm;

  it('needs an exact match, ignoring case', () => {
    expect(check('Take after')).toBe(true);
    expect(check('took after')).toBe(false);
    expect(check('take after someone')).toBe(false);
  });

  it('is left out when the case does not expect a form', () => {
    expect(codeChecks(card(), makeCase())).not.toHaveProperty('dictionaryForm');
  });
});
