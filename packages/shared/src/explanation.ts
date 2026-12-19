import { z } from 'zod';

export const ExplanationSchema = z.object({
  meaning: z
    .string()
    .describe('What the word means in THIS sentence, 1-2 short sentences'),
  construction: z
    .string()
    .nullable()
    .describe('The larger construction or idiom and what it means; null if none'),
  commonUsage: z
    .string()
    .describe('Is this a common use? If not, the common meaning, 1 sentence'),
  memoryTip: z
    .string()
    .describe('One short tip to remember it'),
  example: z.string().describe(
    'A NEW example sentence that MUST contain the exact target word from <word>. ' +
    'Do not substitute a different word, even if the construction allows it.',
    ),
  formality: z
    .enum(['formal', 'neutral', 'informal', 'slang', 'literary'])
    .describe(
      'Formality of the whole expression as used in THIS sentence, including any construction ' +
        '(e.g. "Incredible as it may seem" is literary, even though "incredible" alone is neutral)',
    ),
  level: z
    .enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
    .describe('CEFR level of this word in this meaning'),
});

export type Explanation = z.infer<typeof ExplanationSchema>;
