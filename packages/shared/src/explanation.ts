import { z } from 'zod';

export const ExplanationSchema = z.object({
  meaning: z.string().describe('What the word means in THIS sentence, 1-2 short sentences'),
  construction: z
    .string()
    .nullable()
    .describe(
      'The larger construction or idiom that contains the target word, and what it means. ' +
        'Describe only that one, and leave out any other idioms or phrases in the sentence. ' +
        'Null when the word is just used on its own, even if other idioms are nearby.',
    ),
  commonUsage: z.string().describe('Is this a common use? If not, the common meaning, 1 sentence'),
  memoryTip: z.string().describe('One short tip to remember it'),
  example: z
    .string()
    .describe(
      'A NEW example sentence that MUST contain the exact target word from <word>. ' +
        'Do not substitute a different word, even if the construction allows it.',
    ),

  formality: z
    .enum(['formal', 'neutral', 'informal', 'slang', 'literary'])
    .describe(
      'Formality of the whole expression as used in THIS sentence, including any construction or idiomatic phrasing. ' +
        'Judge the complete expression in context, not just the individual words: ' +
        'unusual or old-fashioned word order can make it formal or literary even when every word is common.',
    ),
  dictionaryForm: z
    .string()
    .describe(
      'The dictionary form of the word or phrase, as a learner would look it up. ' +
        'Only undo verb forms and plurals, e.g. "gave up" → "give up", "mice" → "mouse". ' +
        'Keep informal and shortened words as they are if they have their own dictionary entry; ' +
        'do not replace them with the full or formal version. ' +
        'Otherwise, same as the input.',
    ),

  level: z
    .enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
    .describe('CEFR level of this word in this meaning'),
  seenBefore: z
    .string()
    .nullable()
    .describe(
      'If lookup_word found earlier encounters: one short sentence reminding the learner where they saw it before. Otherwise null.',
    ),
});

export type Explanation = z.infer<typeof ExplanationSchema>;
