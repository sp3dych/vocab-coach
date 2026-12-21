import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/index.js';
import { ExplanationSchema, type Explanation } from '@vocab-coach/shared';
import { Allow, parse as parsePartial } from 'partial-json';
import { throttleLatest } from '../lib/throttle';
import { TruncatedResponseError } from './errors';
import { SYSTEM_PROMPT_V2 } from './prompts';
import { checkCard } from './check';
import type { Encounter } from '../repo/words';

export type PartialExplanation = Partial<Explanation>;

type StreamOptions = {
  encounters?: Encounter[]; // where the learner met the word before (see findEarlierEncounters)
  onPartial?: (card: PartialExplanation) => void; // called as the card grows
  signal?: AbortSignal; // lets the caller cancel (e.g. browser closed)
  throttleMs?: number; // at most one onPartial call per this many ms (default 200)
};

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY from process.env

const model = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';

/** Data only, in tags. The instructions are in the system prompt and the schema descriptions. */
export function getPrompt(word: string, sentence: string, encounters: Encounter[] = []) {
  const parts = [`<word>${word}</word>`, `<sentence>${sentence}</sentence>`];

  // Left out when there are none, so a new word sends exactly the same prompt as the evals
  if (encounters.length) {
    const seen = encounters.map((e) => ({
      sentence: e.sentence,
      book: e.book,
      date: e.created_at.slice(0, 10), // the day is enough
    }));
    parts.push(`<earlier_encounters>${JSON.stringify(seen)}</earlier_encounters>`);
  }

  return parts.join('\n');
}

export async function explanationStream(
  word: string,
  sentence: string,
  { encounters, onPartial, signal, throttleMs = 200 }: StreamOptions = {},
): Promise<{ card: Explanation; message: Anthropic.Message }> {
  // 1. Start the stream. Request options (like `signal`) go in the second argument,
  //    not in the body, so an aborted request really stops the call to Claude.
  const stream = anthropic.messages.stream(
    {
      model,
      max_tokens: 1024,
      system: SYSTEM_PROMPT_V2,
      messages: [{ role: 'user', content: getPrompt(word, sentence, encounters) }],
      output_config: {
        format: zodOutputFormat(ExplanationSchema),
      },
    },
    { signal },
  );

  // 2. Turn snapshots into partial cards, at most one per `throttleMs`.
  //    Returning false means "nothing was sent", so the throttle window doesn't start.
  let lastSent = '';
  const partials = throttleLatest((snapshot: string) => {
    if (!onPartial) return false;

    let partial: PartialExplanation;
    try {
      partial = parsePartial(snapshot, Allow.ALL) as PartialExplanation;
    } catch {
      return false; // not parseable yet (e.g. only "{" so far), so wait for more
    }

    // Skip duplicates: some deltas don't change the parsed result
    const key = JSON.stringify(partial);
    if (key === lastSent) return false;
    lastSent = key;

    onPartial(partial);
    return true;
  }, throttleMs);

  if (onPartial) {
    stream.on('text', (_delta, snapshot) => partials.push(snapshot));
  }

  // 3. Wait for the complete message
  const message = await stream.finalMessage();
  if (message.stop_reason === 'max_tokens') throw new TruncatedResponseError(message);

  // Send the last snapshot the throttle held back, so the card ends complete
  partials.flush();

  // 4. Validate the final JSON. Partials were for display only; this is the trusted card
  const card = ExplanationSchema.parse(JSON.parse(getMessage(message)));

  const warnings = checkCard(card, word);
  if (warnings.length) console.warn(warnings, card.example);

  return { card, message };
}

/**
 * One card without streaming, for the evals. Unlike explanationStream it caches the prompt: evals
 * send many requests within minutes, while single lookups would mostly pay for unused cache writes.
 */
export async function explainWord(
  word: string,
  sentence: string,
): Promise<{ card: Explanation; response: Anthropic.Message }> {
  const response = await anthropic.messages.parse({
    model,
    max_tokens: 1024,
    // Caches everything before the user message, which also includes the output schema (~1,250
    // tokens in all; the system prompt alone would be under the 512-token minimum).
    system: [{ type: 'text', text: SYSTEM_PROMPT_V2, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: getPrompt(word, sentence) }],
    output_config: {
      format: zodOutputFormat(ExplanationSchema),
    },
  });

  if (response.stop_reason === 'max_tokens') {
    throw new TruncatedResponseError(response);
  }

  if (!response.parsed_output) {
    throw new Error('The model returned no parsable output');
  }

  return { card: response.parsed_output, response };
}

export function getMessage(message: Anthropic.Message): string {
  if (!message?.content) {
    throw new Error('No message returned from the model');
  }

  return message.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');
}
