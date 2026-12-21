import type Anthropic from '@anthropic-ai/sdk';
import { findWord } from '../repo/words';
import { z } from 'zod';

export const lookupWordTool: Anthropic.Tool = {
  name: 'lookup_word',
  description:
    "Search the learner's vocabulary deck for earlier encounters with a word or expression. " +
    'Returns up to 5 previous sentences with the book and date. Returns an empty list if the word is new.',
  input_schema: {
    type: 'object',
    properties: {
      word: {
        type: 'string',
        description: 'The word or expression, in the form the learner gave it',
      },
    },
    required: ['word'],
  },
};

const LookupInput = z.object({ word: z.string().min(1) });

export const toolRunners: Record<string, (input: unknown) => Promise<unknown>> = {
  lookup_word: async (input) => {
    const { word } = LookupInput.parse(input); // validate Claude's input like any external input
    const rows = await findWord(word);
    return { count: rows.length, encounters: rows };
  },
};
