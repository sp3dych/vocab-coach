import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { WordRow } from '@vocab-coach/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer } from './server';

let n = 0;
function row(word: string, daysAgo: number, card: object = {}, extra: Partial<WordRow> = {}) {
  return {
    id: String(++n),
    word,
    sentence: `A sentence with ${word}.`,
    book: null,
    explanation: {
      meaning: `meaning of ${word}`,
      construction: null,
      commonUsage: 'c',
      memoryTip: `tip for ${word}`,
      example: 'e',
      formality: 'neutral',
      level: 'B1',
      ...card,
    },
    model: 'test',
    input_tokens: null,
    output_tokens: null,
    cost_usd: null,
    created_at: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString(),
    ...extra,
  } satisfies WordRow;
}

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/** A real MCP client talking to the server in-process. */
async function connect(getWords: () => Promise<WordRow[]>): Promise<Client> {
  const handler = createMcpHandler(() => createServer({ getWords }));
  const client = new Client(
    { name: 'test', version: '0.0.0' },
    { versionNegotiation: { mode: 'auto' } },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
      fetch: (url, init) => handler.fetch(new Request(url, init)),
    }),
  );
  cleanups.push(async () => {
    await client.close();
    await handler.close();
  });
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const block = result.content[0];
  const text = block?.type === 'text' ? block.text : '';
  return { isError: result.isError ?? false, text };
}

type SearchResult = { total: number; words: { word: string; timesSaved: number }[] };

async function search(rows: WordRow[], args?: Record<string, unknown>): Promise<SearchResult> {
  const { text } = await call(await connect(() => Promise.resolve(rows)), 'search_deck', args);
  return JSON.parse(text) as SearchResult;
}

const deck = [
  row('brittle', 1, { level: 'C1' }),
  row('ran', 2, { dictionaryForm: 'run' }),
  row('running', 30, { dictionaryForm: 'run' }),
  row('drawer', 40, {}, { book: 'Dune' }),
];

it('offers only read-only tools, and the quiz prompt', async () => {
  const client = await connect(() => Promise.resolve([]));
  const { tools } = await client.listTools();
  expect(tools.map((t) => [t.name, t.annotations?.readOnlyHint])).toEqual([
    ['search_deck', true],
    ['get_card', true],
  ]);
  expect((await client.listPrompts()).prompts.map((p) => p.name)).toEqual(['quiz']);
});

describe('search_deck', () => {
  it('lists each word once, newest first', async () => {
    const { total, words } = await search(deck);
    expect(total).toBe(3);
    expect(words.map((w) => [w.word, w.timesSaved])).toEqual([
      ['brittle', 1],
      ['run', 2],
      ['drawer', 1],
    ]);
  });

  it.each([
    [{ days: 7 }, ['brittle', 'run']],
    [{ level: 'C1' }, ['brittle']],
    [{ query: 'dune' }, ['drawer']],
    [{ query: 'dune', days: 7 }, []],
  ])('filters by %j', async (args, expected) => {
    expect((await search(deck, args)).words.map((w) => w.word)).toEqual(expected);
  });

  it('counts every match even when the limit cuts the list', async () => {
    const { total, words } = await search(deck, { limit: 1 });
    expect([total, words.length]).toEqual([3, 1]);
  });

  it('still lists a card it cannot read', async () => {
    const { words } = await search([row('odd', 1, {}, { explanation: null })]);
    expect(words).toMatchObject([{ word: 'odd', sentence: 'A sentence with odd.' }]);
  });
});

describe('get_card', () => {
  it.each(['run', 'RAN'])('finds every encounter for %j', async (word) => {
    const { text } = await call(await connect(() => Promise.resolve(deck)), 'get_card', { word });
    expect(JSON.parse(text)).toMatchObject({
      word: 'run',
      encounters: [
        { wordInSentence: 'ran', explanation: { memoryTip: 'tip for ran' } },
        { wordInSentence: 'running' },
      ],
    });
  });

  it('returns an error for a word that is not saved', async () => {
    const result = await call(await connect(() => Promise.resolve(deck)), 'get_card', {
      word: 'zebra',
    });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('not in the deck');
  });
});

it('passes API errors on to the model', async () => {
  const client = await connect(() => Promise.reject(new Error('Could not reach the API')));
  expect(await call(client, 'search_deck')).toEqual({
    isError: true,
    text: expect.stringContaining('Could not reach the API') as string,
  });
});

it('fills the number of days into the quiz prompt', async () => {
  const client = await connect(() => Promise.resolve([]));
  const quiz = async (args?: Record<string, string>) =>
    JSON.stringify((await client.getPrompt({ name: 'quiz', arguments: args })).messages);
  expect(await quiz()).toContain('last 7 days');
  expect(await quiz({ days: '30' })).toContain('last 30 days');
  await expect(quiz({ days: 'soon' })).rejects.toThrow();
});
