import type { Explanation, ExplainRequest, WordRow } from '@vocab-coach/shared';
import { createSseParser } from './sse';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`API request failed with status ${status}`);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

export function getWords(): Promise<WordRow[]> {
  return request<WordRow[]>('/api/words');
}

export function login(password: string): Promise<void> {
  return request<void>('/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) });
}

export function logout(): Promise<void> {
  return request<void>('/api/auth/logout', { method: 'POST' });
}

export type PartialExplanation = Partial<Explanation>;

type StreamExplainOptions = {
  /** Called with the card-so-far each time the server sends a `partial` event. */
  onPartial?: (card: PartialExplanation) => void;
  /** Called when the server reports a tool call (e.g. `lookup_word`) before the card starts. */
  onTool?: (tool: string, input: unknown) => void;
  signal?: AbortSignal;
};

/**
 * POST /api/explain and read its Server-Sent Events response.
 *
 * The server may send `tool` events (e.g. a deck lookup), then `partial` events while
 * the card is being written, then one `done`
 * event carrying the saved WordRow, or one `error` event. EventSource only supports
 * GET, so the stream is read by hand from `res.body`.
 *
 * Resolves with the saved row. Rejects with ApiError for non-2xx responses (e.g. 400),
 * or with a plain Error carrying the server's message for an `error` event.
 */
export async function streamExplain(
  req: ExplainRequest,
  { onPartial, onTool, signal }: StreamExplainOptions = {},
): Promise<WordRow> {
  const res = await fetch('/api/explain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(req),
    signal,
  });

  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    throw new ApiError(res.status, body);
  }
  if (!res.body) throw new Error('The server sent an empty response.');

  let result: WordRow | undefined;
  let serverError: string | undefined;

  const parser = createSseParser(({ event, data }) => {
    if (event === 'partial') {
      onPartial?.(JSON.parse(data) as PartialExplanation);
    } else if (event === 'tool') {
      const body = JSON.parse(data) as { tool?: unknown; input?: unknown };
      if (typeof body.tool === 'string') onTool?.(body.tool, body.input);
    } else if (event === 'done') {
      result = JSON.parse(data) as WordRow;
    } else if (event === 'error') {
      const body = JSON.parse(data) as { message?: unknown };
      serverError = typeof body.message === 'string' ? body.message : 'Something went wrong.';
    }
  });

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parser.push(value);
  }
  parser.flush();

  if (serverError) throw new Error(serverError);
  if (!result) throw new Error('The stream ended before the explanation was saved.');
  return result;
}

/** A short, user-facing message for any error thrown by this module. */
export function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Your session has expired. Reload the page to log in again.';
    if (err.status === 429) return 'You have reached the daily limit. Try again tomorrow.';
    if (err.status === 400) return 'Please check the word and sentence and try again.';
    if (err.status === 501) return 'Not implemented yet. /api/explain is waiting for your code.';
    return `The server responded with ${err.status}.`;
  }
  if (err instanceof TypeError) return 'Could not reach the API. Is `pnpm dev` running?';
  return err instanceof Error ? err.message : String(err);
}
