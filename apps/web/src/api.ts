import type { ExplainRequest, WordRow } from '@vocab-coach/shared';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`API request failed with status ${status}`);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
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

// TODO(you): once ExplanationSchema exists, type the result (and consider validating it).
export function postExplain(req: ExplainRequest): Promise<unknown> {
  return request<unknown>('/api/explain', { method: 'POST', body: JSON.stringify(req) });
}

// TODO(you): if /api/explain streams its response, read it here instead of res.json():
//   use res.body (a ReadableStream), decode chunks with TextDecoder, and hand partial
//   text to the UI via a callback as it arrives.
