import { expect, it, vi } from 'vitest';

vi.stubEnv('ANTHROPIC_API_KEY', 'test'); // the client is created on import; no request is sent
const { getPrompt } = await import('./explain');

it('sends only the word and sentence when the word is new', () => {
  expect(getPrompt('brittle', 'The pages were brittle.')).toBe(
    '<word>brittle</word>\n<sentence>The pages were brittle.</sentence>',
  );
});

it('adds earlier encounters with their book and day', () => {
  const prompt = getPrompt('brittle', 'The pages were brittle.', [
    { sentence: 'Brittle bones break.', book: 'Dune', created_at: '2026-12-19T10:30:00.000Z' },
  ]);
  expect(prompt).toContain(
    '<earlier_encounters>[{"sentence":"Brittle bones break.","book":"Dune","date":"2026-12-19"}]</earlier_encounters>',
  );
});
