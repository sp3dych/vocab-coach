import { readFileSync } from 'node:fs';
import { ExplanationSchema } from '@vocab-coach/shared';
import { z } from 'zod';

/** Card fields that hold free text, so they can be searched. */
export const TextField = z.enum([
  'meaning',
  'construction',
  'commonUsage',
  'memoryTip',
  'example',
  'seenBefore',
]);
export type TextField = z.infer<typeof TextField>;

const Phrases = z.array(z.string().min(1)).min(1);

/** Mention rules. Every match is on whole words and ignores case. */
const MentionRules = z
  .object({
    /** Each inner list is a group: at least one phrase from every group must appear. */
    mustMentionAny: z.array(Phrases).min(1).optional(),
    /** None of these may appear. */
    mustNotMention: Phrases.optional(),
  })
  .strict();

export const ExpectSchema = MentionRules.extend({
  construction: z.enum(['required', 'null']).optional(),
  formality: z.array(ExplanationSchema.shape.formality).min(1).optional(),
  /** Allowed CEFR levels. Use a range, because levels are fuzzy. */
  level: z.array(ExplanationSchema.shape.level).min(1).optional(),
  /** Accepted dictionary forms. The whole field must equal one of them, ignoring case. */
  dictionaryForm: Phrases.optional(),
  /** Whether seenBefore should be filled. Evals run with an empty deck, so the default is 'null'. */
  seenBefore: z.enum(['required', 'null']).default('null'),
  /**
   * Forms the example may use; one of them must appear.
   * Leave it out to require `word` itself; use null to skip the check (typos, bad input).
   */
  exampleForms: Phrases.nullable().optional(),
  /** Mention rules for a single field instead of the whole card. */
  fields: z.partialRecord(TextField, MentionRules).optional(),
}).strict();

export const CaseSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/, 'use kebab-case'),
    /** dev: tune the prompt on these. holdout: report on these and run them rarely. */
    set: z.enum(['dev', 'holdout']),
    word: z.string().min(1),
    sentence: z.string().min(1),
    /** What a good answer says. For the model grader and for people; code checks ignore it. */
    reference: z.string().min(1),
    expect: ExpectSchema,
  })
  .strict();

export type Case = z.infer<typeof CaseSchema>;
export type Expect = z.infer<typeof ExpectSchema>;

export const CasesSchema = z.array(CaseSchema).superRefine((cases, ctx) => {
  const seen = new Set<string>();
  cases.forEach((c, i) => {
    if (seen.has(c.id))
      ctx.addIssue({ code: 'custom', message: `duplicate id "${c.id}"`, path: [i, 'id'] });
    seen.add(c.id);
  });
});

const CASES_PATH = new URL('./cases.json', import.meta.url);

/** Reads and validates cases.json. A typo in a case fails loudly here instead of skipping a check. */
export function loadCases(path: URL | string = CASES_PATH): Case[] {
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
  const result = CasesSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Invalid cases file ${String(path)}:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
