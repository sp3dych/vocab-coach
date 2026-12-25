import { ExplanationSchema } from './explanation';
import type { WordRow } from './index';

/**
 * A card as stored in the deck. Fields added to ExplanationSchema later are optional here,
 * so cards saved before them still render. Make each newly added field optional too.
 */
export const SavedExplanationSchema = ExplanationSchema.partial({
  seenBefore: true,
  dictionaryForm: true,
});

/** The form to learn: the card's dictionary form, or the word as typed on older cards. */
export function learnedForm(row: Pick<WordRow, 'word' | 'explanation'>): string {
  const form = (row.explanation as { dictionaryForm?: unknown } | null)?.dictionaryForm;
  return typeof form === 'string' && form.trim() ? form.trim() : row.word.trim();
}

/** All saved rows for one dictionary form ("ran" and "running" are both "run"), ignoring case. */
export type WordGroup = {
  key: string;
  /** Dictionary form, as spelled in the newest row. */
  word: string;
  /** Newest first. */
  rows: WordRow[];
};

export function groupKey(word: string): string {
  return word.trim().toLowerCase();
}

/**
 * Groups rows by dictionary form. Groups are ordered by their newest row, and rows inside a group
 * newest first, whatever order the input is in.
 */
export function groupByWord(rows: WordRow[]): WordGroup[] {
  const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const groups = new Map<string, WordGroup>();
  for (const row of sorted) {
    const key = groupKey(learnedForm(row));
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { key, word: learnedForm(row), rows: [row] });
  }
  return [...groups.values()];
}

/** Case-insensitive substring match on the word, dictionary form, sentence, book and meaning. */
export function matchesQuery(row: WordRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const meaning = (row.explanation as { meaning?: unknown } | null)?.meaning;
  return [
    row.word,
    learnedForm(row),
    row.sentence,
    row.book,
    typeof meaning === 'string' ? meaning : null,
  ].some((field) => field?.toLowerCase().includes(q));
}
