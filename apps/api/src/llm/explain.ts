import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/index.js';
import { ExplanationSchema, type Explanation } from '@vocab-coach/shared';
import { Allow, parse as parsePartial } from 'partial-json';
import { throttleLatest } from '../lib/throttle';
import { TruncatedResponseError } from './errors';
import { SYSTEM_PROMPT_V2 } from './prompts';
import { checkCard } from './check';
import { lookupWordTool, toolRunners } from './tools';

const MAX_TURNS = 4; // safety net: never loop forever

export type PartialExplanation = Partial<Explanation>;

type StreamOptions = {
  onPartial?: (card: PartialExplanation) => void; // called as the card grows
  onTool?: (tool: string, input: unknown) => void; // notified before a tool runs (the loop runs it)
  signal?: AbortSignal; // lets the caller cancel (e.g. browser closed)
  throttleMs?: number; // at most one onPartial call per this many ms (default 200)
};

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY from process.env

const model = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';

function getPrompt(word: string, sentence: string) {
  return [`<word>${word}</word>`, `<sentence>${sentence}</sentence>`].join('\n');
}

export async function explanationStream(
  word: string,
  sentence: string,
  { onPartial, signal, onTool, throttleMs = 200 }: StreamOptions = {},
) {
  // 1. Start the stream. Request options (like `signal`) go in the second argument,
  //    not in the body, so an aborted request really stops the call to Claude.
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: getPrompt(word, sentence) }];
  const turns: Anthropic.Message[] = []; // keep every response, for cost

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const stream = anthropic.messages.stream(
      {
        model,
        max_tokens: 1024,
        system: SYSTEM_PROMPT_V2,
        messages,
        tools: [lookupWordTool],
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
    turns.push(message);

    // 4. Final answer: same guards as milestone 1–2
    if (message.stop_reason !== 'tool_use') {
      if (message.stop_reason === 'max_tokens') throw new TruncatedResponseError(message);

      // Send the last snapshot the throttle held back, so the card ends complete
      partials.flush();

      // Validate the final JSON. Partials were for display only; this is the trusted card
      const card = ExplanationSchema.parse(JSON.parse(getMessage(message)));

      const warnings = checkCard(card, word);
      if (warnings.length) console.warn(warnings, card.example);

      return { card, turns, message };
    }

    // 5. Claude asked for tools. Add its turn (including the tool_use blocks) to the history
    messages.push({ role: 'assistant', content: message.content });

    // 6. Run every tool it asked for; one tool_result per tool_use block
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of message.content) {
      if (block.type !== 'tool_use') continue;
      onTool?.(block.name, block.input); // lets the UI show "Checking your deck…"

      try {
        const runner = toolRunners[block.name];
        if (!runner) throw new Error(`Unknown tool: ${block.name}`);
        const output = await runner(block.input);
        results.push({
          type: 'tool_result',
          tool_use_id: block.id,
          content: JSON.stringify(output),
        });
      } catch (err) {
        // Tell Claude the tool failed, rather than crashing the whole request
        results.push({
          type: 'tool_result',
          tool_use_id: block.id,
          content: err instanceof Error ? err.message : String(err),
          is_error: true,
        });
      }
    }

    // 7. Send the results back as a user turn, then loop
    messages.push({ role: 'user', content: results });
  }

  throw new Error(`No final answer after ${MAX_TURNS} turns`);
}

export async function explainWord(
  word: string,
  sentence: string,
): Promise<{ card: Explanation; response: Anthropic.Message }> {
  const response = await anthropic.messages.parse({
    model,
    max_tokens: 1024,
    system: SYSTEM_PROMPT_V2,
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
