import type { Explanation } from '@vocab-coach/shared';
import type { Case } from './cases';
import type { Summary } from './summary';

/** What generateCard returns for one card. */
export type Generation = {
  card: Explanation;
  /** Model id that answered (from the response, not from config). */
  model: string;
  /** The whole prompt, cached or not. */
  inputTokens: number;
  outputTokens: number;
  /** What was paid. */
  costUsd: number;
  /** The price without caching, which is what a card costs in the app. */
  uncachedCostUsd: number;
};

/** What gradeCard returns. Score names are up to you (e.g. accuracy, clarity, constructionQuality). */
export type Grade = {
  reasoning: string;
  /** 1–5 each. */
  scores: Record<string, number>;
  model: string;
  costUsd: number;
  uncachedCostUsd: number;
};

/** One card: one case, one run. */
export type RunResult = {
  caseId: string;
  set: Case['set'];
  run: number;
  /** Time to generate the card, not counting grading. */
  latencyMs: number;
  generation?: Generation;
  /** Set when generation failed (API error, truncation, invalid JSON). */
  error?: string;
  checks?: Record<string, boolean>;
  grade?: Grade;
  gradeError?: string;
};

export type RunMeta = {
  label: string;
  note: string | null;
  startedAt: string;
  finishedAt: string;
  gitCommit: string | null;
  gitDirty: boolean;
  set: 'dev' | 'holdout' | 'all';
  runsPerCase: number;
  caseIds: string[];
  graded: boolean;
  /** Models actually seen in responses. */
  models: string[];
  graderModels: string[];
};

/** What `pnpm eval` writes to evals/results/. */
export type ResultsFile = { meta: RunMeta; summary: Summary; results: RunResult[] };
