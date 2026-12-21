import type { Explanation } from '@vocab-coach/shared';
import { TextField, type Case } from './cases';

/** The schema asks for `meaning` in "1-2 short sentences". */
export const MAX_MEANING_SENTENCES = 2;

type Rules = { mustMentionAny?: string[][]; mustNotMention?: string[] };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Curly apostrophes (which models often write) become straight ones. */
const straighten = (s: string) => s.replace(/[‘’ʼ]/g, "'");

/**
 * Whole words only, case-insensitive: "ill" does not match "will".
 * "Whole word" means no letter or digit right before or after, so phrases that start or end
 * with punctuation ("'tis") work, which `\b` can't do.
 */
export const mentions = (text: string, phrase: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escape(straighten(phrase))}(?![\\p{L}\\p{N}])`, 'iu').test(
    straighten(text),
  );

/** Same text, ignoring case, outer spaces and apostrophe style. */
const sameText = (a: string, b: string) =>
  straighten(a).trim().toLowerCase() === straighten(b).trim().toLowerCase();

/** Lowercase, punctuation stripped, spaces collapsed. For comparing sentences. */
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Rough sentence count. Ignores common abbreviations so "e.g." doesn't end a sentence. */
export function countSentences(text: string): number {
  const cleaned = text.replace(/\b(e\.g|i\.e|etc|vs|mr|mrs|ms|dr)\./gi, '$1').trim();
  if (!cleaned) return 0;
  const ends = cleaned.match(/[.!?]+["'”’)]*(?=\s|$)/g)?.length ?? 0;
  // Text that doesn't end with punctuation still counts as a sentence
  return /[.!?]["'”’)]*$/.test(cleaned) ? ends : ends + 1;
}

/** Text of the card's free-text fields only (not formality/level, so "formal" isn't matched). */
function cardText(card: Explanation): string {
  return TextField.options
    .map((f) => card[f])
    .filter(Boolean)
    .join(' ');
}

function applyRules(results: Record<string, boolean>, prefix: string, text: string, rules: Rules) {
  if (rules.mustMentionAny) {
    results[`${prefix}mustMention`] = rules.mustMentionAny.every((group) =>
      group.some((p) => mentions(text, p)),
    );
  }
  if (rules.mustNotMention) {
    results[`${prefix}mustNotMention`] = !rules.mustNotMention.some((p) => mentions(text, p));
  }
}

/**
 * Deterministic checks for one card. Keys are check names, values are pass/fail.
 * A check that doesn't apply to the case is left out, not counted as a pass.
 */
export function codeChecks(
  card: Explanation,
  { word, sentence, expect }: Pick<Case, 'word' | 'sentence' | 'expect'>,
): Record<string, boolean> {
  const results: Record<string, boolean> = {};

  // Example: uses the word (or one of its accepted forms) and is not the input sentence
  if (expect.exampleForms !== null) {
    const forms = expect.exampleForms ?? [word];
    results.exampleUsesWord = forms.some((f) => mentions(card.example, f));
  }
  const example = normalize(card.example);
  results.exampleIsNew = example !== '' && !example.includes(normalize(sentence));

  // Evals run with an empty deck, so a filled seenBefore is made up
  results.seenBefore =
    expect.seenBefore === 'null' ? card.seenBefore === null : Boolean(card.seenBefore);

  results.meaningLength = countSentences(card.meaning) <= MAX_MEANING_SENTENCES;

  if (expect.construction === 'required') results.construction = Boolean(card.construction);
  if (expect.construction === 'null') results.construction = card.construction === null;

  if (expect.formality) results.formality = expect.formality.includes(card.formality);
  if (expect.level) results.level = expect.level.includes(card.level);

  // Exact, because the deck groups cards by this field: "to run" or "take after someone" would
  // start a second group next to "run" and "take after"
  if (expect.dictionaryForm) {
    results.dictionaryForm = expect.dictionaryForm.some((f) => sameText(card.dictionaryForm, f));
  }

  applyRules(results, '', cardText(card), expect);

  for (const [field, rules] of Object.entries(expect.fields ?? {})) {
    if (rules) applyRules(results, `${field}.`, card[field as TextField] ?? '', rules);
  }

  return results;
}
