import type { RunResult } from './types';

/** A grader score at or below this counts as a failure in the report. */
export const LOW_SCORE = 2;

export type Rate = { pass: number; total: number; rate: number };

export type CaseSummary = {
  caseId: string;
  runs: number;
  errors: number;
  /** Runs where every code check passed (and generation didn't fail). */
  passedRuns: number;
  /** Passed in some runs and failed in others. */
  flaky: boolean;
  /** Check name → how many runs failed it. */
  failedChecks: Record<string, number>;
  /** Mean of every grader score over the runs, if graded. */
  meanScore: number | null;
};

export type Failure = { caseId: string; run: number; reasons: string[] };

export type Summary = {
  cards: number;
  errors: number;
  gradeErrors: number;
  /** Share of cards where every code check passed. Errors count as failures. */
  allChecksPass: Rate;
  checks: Record<string, Rate>;
  scores: Record<string, { mean: number; min: number; n: number }>;
  cost: {
    /** What a card costs in the app, which doesn't cache. */
    perCardUsd: number;
    /** What this run cost. */
    generationUsd: number;
    gradingUsd: number;
    /** What caching saved in this run. Missing in files from before caching. */
    cacheSavedUsd?: number;
  };
  tokens: { meanInput: number; meanOutput: number };
  latencyMs: { p50: number; p95: number; max: number };
  cases: CaseSummary[];
  failures: Failure[];
};

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0);
const rate = (pass: number, total: number): Rate => ({
  pass,
  total,
  rate: total ? pass / total : 0,
});

/** Nearest-rank percentile; 0 for an empty list. */
export function percentile(xs: number[], p: number): number {
  if (!xs.length) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i]!;
}

const failedNames = (checks: Record<string, boolean> = {}) =>
  Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);

const passedAll = (r: RunResult) => !r.error && failedNames(r.checks).length === 0;

export function summarize(results: RunResult[]): Summary {
  const ok = results.filter((r) => r.generation);

  // Code checks: pass rate per check name
  const checks: Record<string, Rate> = {};
  for (const r of ok) {
    for (const [name, passed] of Object.entries(r.checks ?? {})) {
      const c = (checks[name] ??= rate(0, 0));
      checks[name] = rate(c.pass + (passed ? 1 : 0), c.total + 1);
    }
  }

  // Grader scores: mean and min per score name
  const byScore: Record<string, number[]> = {};
  for (const r of results) {
    for (const [name, value] of Object.entries(r.grade?.scores ?? {})) {
      (byScore[name] ??= []).push(value);
    }
  }
  const scores = Object.fromEntries(
    Object.entries(byScore).map(([name, xs]) => [
      name,
      { mean: mean(xs), min: Math.min(...xs), n: xs.length },
    ]),
  );

  // Per case: pass counts and flakiness across runs
  const byCase = new Map<string, RunResult[]>();
  for (const r of results) byCase.set(r.caseId, [...(byCase.get(r.caseId) ?? []), r]);
  const cases: CaseSummary[] = [...byCase].map(([caseId, runs]) => {
    const failedChecks: Record<string, number> = {};
    for (const r of runs) {
      for (const name of failedNames(r.checks)) failedChecks[name] = (failedChecks[name] ?? 0) + 1;
    }
    const passedRuns = runs.filter(passedAll).length;
    const caseScores = runs.flatMap((r) => Object.values(r.grade?.scores ?? {}));
    return {
      caseId,
      runs: runs.length,
      errors: runs.filter((r) => r.error).length,
      passedRuns,
      flaky: passedRuns > 0 && passedRuns < runs.length,
      failedChecks,
      meanScore: caseScores.length ? mean(caseScores) : null,
    };
  });

  // Every card with a problem, and why
  const failures: Failure[] = [];
  for (const r of results) {
    const reasons: string[] = [];
    if (r.error) reasons.push(`error: ${r.error}`);
    reasons.push(...failedNames(r.checks));
    for (const [name, value] of Object.entries(r.grade?.scores ?? {})) {
      if (value <= LOW_SCORE) reasons.push(`${name}=${value}`);
    }
    if (r.gradeError) reasons.push(`grade error: ${r.gradeError}`);
    if (reasons.length) failures.push({ caseId: r.caseId, run: r.run, reasons });
  }

  const latencies = ok.map((r) => r.latencyMs);
  const calls = results.flatMap((r) => [r.generation ?? [], r.grade ?? []].flat());

  return {
    cards: results.length,
    errors: results.filter((r) => r.error).length,
    gradeErrors: results.filter((r) => r.gradeError).length,
    allChecksPass: rate(results.filter(passedAll).length, results.length),
    checks,
    scores,
    cost: {
      perCardUsd: mean(ok.map((r) => r.generation!.uncachedCostUsd)),
      generationUsd: sum(ok.map((r) => r.generation!.costUsd)),
      gradingUsd: sum(results.map((r) => r.grade?.costUsd ?? 0)),
      cacheSavedUsd: sum(calls.map((c) => c.uncachedCostUsd - c.costUsd)),
    },
    tokens: {
      meanInput: mean(ok.map((r) => r.generation!.inputTokens)),
      meanOutput: mean(ok.map((r) => r.generation!.outputTokens)),
    },
    latencyMs: {
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
      max: latencies.length ? Math.max(...latencies) : 0,
    },
    cases,
    failures,
  };
}

const pct = (r: Rate) => `${(r.rate * 100).toFixed(0).padStart(3)}%  ${r.pass}/${r.total}`;
const usd = (n: number) => `$${n.toFixed(4)}`;

/** Plain-text report for the terminal. */
export function formatSummary(s: Summary, { maxFailures = 40 } = {}): string {
  const lines: string[] = [];
  const width = Math.max(18, ...Object.keys(s.checks).map((k) => k.length));

  lines.push(`Cards: ${s.cards}   errors: ${s.errors}   grade errors: ${s.gradeErrors}`);
  lines.push('');
  lines.push('Code checks');
  lines.push(`  ${'ALL CHECKS PASS'.padEnd(width)}  ${pct(s.allChecksPass)}`);
  for (const [name, r] of Object.entries(s.checks).sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`  ${name.padEnd(width)}  ${pct(r)}`);
  }

  if (Object.keys(s.scores).length) {
    lines.push('');
    lines.push('Grader scores (1–5)');
    for (const [name, x] of Object.entries(s.scores)) {
      lines.push(`  ${name.padEnd(width)}  mean ${x.mean.toFixed(2)}  min ${x.min}  n=${x.n}`);
    }
  }

  lines.push('');
  lines.push(
    `Cost: ${usd(s.cost.perCardUsd)}/card in the app. This run: ` +
      `${usd(s.cost.generationUsd)} generation, ${usd(s.cost.gradingUsd)} grading` +
      (s.cost.cacheSavedUsd === undefined ? '' : ` (caching saved ${usd(s.cost.cacheSavedUsd)})`),
  );
  lines.push(
    `Tokens/card: ${s.tokens.meanInput.toFixed(0)} in / ${s.tokens.meanOutput.toFixed(0)} out`,
  );
  lines.push(
    `Latency: p50 ${s.latencyMs.p50} ms, p95 ${s.latencyMs.p95} ms, max ${s.latencyMs.max} ms`,
  );

  const flaky = s.cases.filter((c) => c.flaky);
  if (flaky.length) {
    lines.push('');
    lines.push(`Flaky cases (${flaky.length}): pass in some runs, fail in others`);
    for (const c of flaky) lines.push(`  ${c.caseId}  ${c.passedRuns}/${c.runs}`);
  }

  // Every card failed with the same reason (e.g. a setup error): say it once
  const reasons = new Set(s.failures.map((f) => f.reasons.join(', ')));
  if (s.failures.length > 1 && s.failures.length === s.cards && reasons.size === 1) {
    lines.push('');
    lines.push(`All ${s.cards} cards failed the same way: ${[...reasons][0]}`);
  } else if (s.failures.length) {
    lines.push('');
    lines.push(`Failures (${s.failures.length})`);
    for (const f of s.failures.slice(0, maxFailures)) {
      lines.push(`  ${f.caseId} #${f.run}: ${f.reasons.join(', ')}`);
    }
    if (s.failures.length > maxFailures) {
      lines.push(`  … and ${s.failures.length - maxFailures} more (see the results file)`);
    }
  }

  return lines.join('\n');
}
