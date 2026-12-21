import { describe, expect, it } from 'vitest';
import type { Explanation } from '@vocab-coach/shared';
import { formatComparison } from './compare';
import { formatSummary, percentile, summarize } from './summary';
import type { ResultsFile, RunMeta, RunResult } from './types';

const card: Explanation = {
  meaning: 'm',
  construction: null,
  commonUsage: 'c',
  memoryTip: 't',
  example: 'e',
  formality: 'neutral',
  dictionaryForm: 'w',
  level: 'B1',
  seenBefore: null,
};

function result(
  caseId: string,
  run: number,
  checks: Record<string, boolean>,
  extra: Partial<RunResult> = {},
): RunResult {
  return {
    caseId,
    set: 'dev',
    run,
    latencyMs: 1000,
    generation: {
      card,
      model: 'm',
      inputTokens: 1000,
      outputTokens: 200,
      costUsd: 0.003,
      uncachedCostUsd: 0.004,
    },
    checks,
    ...extra,
  };
}

const errored = (caseId: string, run: number): RunResult => ({
  caseId,
  set: 'dev',
  run,
  latencyMs: 50,
  error: 'boom',
});

describe('percentile', () => {
  it('uses nearest rank', () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
    expect(percentile([], 50)).toBe(0);
  });
});

describe('summarize', () => {
  const results = [
    result('a', 1, { exampleUsesWord: true, formality: true }),
    result('a', 2, { exampleUsesWord: true, formality: false }),
    result('b', 1, { exampleUsesWord: false }, { latencyMs: 3000 }),
    errored('b', 2),
  ];
  const s = summarize(results);

  it('counts cards and errors', () => {
    expect(s.cards).toBe(4);
    expect(s.errors).toBe(1);
  });

  it('computes a pass rate per check, over cards that generated', () => {
    expect(s.checks.exampleUsesWord).toEqual({ pass: 2, total: 3, rate: 2 / 3 });
    expect(s.checks.formality).toEqual({ pass: 1, total: 2, rate: 0.5 });
  });

  it('counts errors as failures in the all-checks rate', () => {
    expect(s.allChecksPass).toEqual({ pass: 1, total: 4, rate: 0.25 });
  });

  it('marks a case flaky when it passes some runs and fails others', () => {
    const a = s.cases.find((c) => c.caseId === 'a')!;
    const b = s.cases.find((c) => c.caseId === 'b')!;
    expect(a).toMatchObject({ passedRuns: 1, flaky: true, failedChecks: { formality: 1 } });
    expect(b).toMatchObject({ passedRuns: 0, flaky: false, errors: 1 });
  });

  it('sums cost and averages tokens over generated cards only', () => {
    expect(s.cost.generationUsd).toBeCloseTo(0.009); // what was paid
    expect(s.cost.perCardUsd).toBeCloseTo(0.004); // what a card costs in the app, uncached
    expect(s.cost.cacheSavedUsd).toBeCloseTo(0.003);
    expect(s.tokens).toEqual({ meanInput: 1000, meanOutput: 200 });
    expect(s.latencyMs.max).toBe(3000);
  });

  it('lists failures with reasons', () => {
    expect(s.failures).toEqual([
      { caseId: 'a', run: 2, reasons: ['formality'] },
      { caseId: 'b', run: 1, reasons: ['exampleUsesWord'] },
      { caseId: 'b', run: 2, reasons: ['error: boom'] },
    ]);
  });

  it('averages grader scores and reports low scores as failures', () => {
    const grade = (accuracy: number) => ({
      reasoning: 'r',
      scores: { accuracy, clarity: 4 },
      model: 'judge',
      costUsd: 0.001,
      uncachedCostUsd: 0.001,
    });
    const g = summarize([
      result('a', 1, {}, { grade: grade(5) }),
      result('a', 2, {}, { grade: grade(2) }),
      result('b', 1, {}, { gradeError: 'judge failed' }),
    ]);
    expect(g.scores.accuracy).toEqual({ mean: 3.5, min: 2, n: 2 });
    expect(g.cost.gradingUsd).toBeCloseTo(0.002);
    expect(g.gradeErrors).toBe(1);
    expect(g.failures).toEqual([
      { caseId: 'a', run: 2, reasons: ['accuracy=2'] },
      { caseId: 'b', run: 1, reasons: ['grade error: judge failed'] },
    ]);
  });

  it('handles a run where every card failed', () => {
    const e = summarize([errored('a', 1)]);
    expect(e.cost.perCardUsd).toBe(0);
    expect(e.latencyMs).toEqual({ p50: 0, p95: 0, max: 0 });
    expect(formatSummary(e)).toContain('errors: 1');
  });

  it('says a shared failure once instead of listing every card', () => {
    const text = formatSummary(summarize([errored('a', 1), errored('b', 1), errored('a', 2)]));
    expect(text).toContain('All 3 cards failed the same way: error: boom');
    expect(text).not.toContain('Failures (');
  });

  it('formats a readable report', () => {
    const text = formatSummary(s);
    expect(text).toContain('ALL CHECKS PASS');
    expect(text).toContain('Flaky cases (1)');
    expect(text).toContain('b #2: error: boom');
  });
});

describe('formatComparison', () => {
  const meta = (label: string, extra: Partial<RunMeta> = {}): RunMeta => ({
    label,
    note: null,
    startedAt: '2026-12-20T10:00:00.000Z',
    finishedAt: '2026-12-20T10:05:00.000Z',
    gitCommit: 'abc123',
    gitDirty: false,
    set: 'dev',
    runsPerCase: 1,
    caseIds: ['a', 'b'],
    graded: false,
    models: [label],
    graderModels: [],
    ...extra,
  });
  const file = (label: string, results: RunResult[], extra?: Partial<RunMeta>): ResultsFile => ({
    meta: meta(label, extra),
    summary: summarize(results),
    results,
  });

  it('shows deltas, regressions and improvements', () => {
    const a = file('sonnet', [result('a', 1, { x: true }), result('b', 1, { x: false })]);
    const b = file('haiku', [result('a', 1, { x: false }), result('b', 1, { x: true })]);
    const text = formatComparison(a, b);
    expect(text).toContain('Regressions (1): a');
    expect(text).toContain('Improvements (1): b');
    expect(text).toContain('cost / card');
  });

  it('warns when the runs are not comparable', () => {
    const a = file('sonnet', [result('a', 1, {})], { graderModels: ['judge-1'] });
    const b = file('haiku', [result('a', 1, {})], {
      caseIds: ['a'],
      runsPerCase: 3,
      graderModels: ['judge-2'],
    });
    const text = formatComparison(a, b);
    expect(text).toContain('Different cases');
    expect(text).toContain('Different runs per case');
    expect(text).toContain('Different grader models');
  });
});
