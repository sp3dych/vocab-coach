// Loads the root .env before anything reads process.env (explain.ts reads CLAUDE_MODEL on import).
// Run from the repo root: `pnpm eval`.
import 'dotenv/config';

import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { loadCases, type Case } from './cases';
import { codeChecks } from './checks';
import { generateCard } from './generate';
import { gradeCard } from './grade';
import { formatSummary, summarize } from './summary';
import type { ResultsFile, RunMeta, RunResult } from './types';

const HELP = `Usage: pnpm eval [options]

  --set <dev|holdout|all>  which cases to run (default: dev)
  --only <id,id>           run only these case ids (ignores --set)
  --runs <n>               runs per case (default: 3)
  --concurrency <n>        cards generated at once (default: 4)
  --skip-grade             code checks only, no model grader
  --label <name>           name for the results file (default: CLAUDE_MODEL or "default")
  --note <text>            what changed in this run, saved in the results file

Examples:
  pnpm eval
  CLAUDE_MODEL=claude-haiku-5-5 pnpm eval --set holdout --note "haiku baseline"
  pnpm eval --only separated-turned-down,sarcasm-brilliant --runs 1 --skip-grade`;

const RESULTS_DIR = new URL('./results/', import.meta.url);

function parseCli() {
  const { values } = parseArgs({
    options: {
      set: { type: 'string', default: 'dev' },
      only: { type: 'string' },
      runs: { type: 'string', default: '3' },
      concurrency: { type: 'string', default: '4' },
      'skip-grade': { type: 'boolean', default: false },
      label: { type: 'string' },
      note: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.help) {
    console.log(HELP);
    process.exit(0);
  }

  const sets = ['dev', 'holdout', 'all'] as const;
  const set = sets.find((s) => s === values.set) ?? fail(`--set must be dev, holdout or all`);
  const runs = positiveInt(values.runs, '--runs');
  const concurrency = positiveInt(values.concurrency, '--concurrency');
  const only = values.only
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const label = values.label ?? process.env.CLAUDE_MODEL ?? 'default';

  return { set, only, runs, concurrency, grade: !values['skip-grade'], label, note: values.note };
}

function positiveInt(value: string, name: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) fail(`${name} must be a positive integer`);
  return n;
}

function fail(message: string): never {
  console.error(`${message}\n\n${HELP}`);
  process.exit(2);
}

function pickCases(all: Case[], set: RunMeta['set'], only?: string[]): Case[] {
  if (only?.length) {
    const unknown = only.filter((id) => !all.some((c) => c.id === id));
    if (unknown.length) fail(`Unknown case id(s): ${unknown.join(', ')}`);
    return all.filter((c) => only.includes(c.id));
  }
  return set === 'all' ? all : all.filter((c) => c.set === set);
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function runOne(c: Case, run: number, grade: boolean): Promise<RunResult> {
  const base = { caseId: c.id, set: c.set, run };
  const started = performance.now();

  let generation;
  try {
    generation = await generateCard(c);
  } catch (err) {
    return {
      ...base,
      latencyMs: Math.round(performance.now() - started),
      error: errorMessage(err),
    };
  }
  const latencyMs = Math.round(performance.now() - started);

  const result: RunResult = {
    ...base,
    latencyMs,
    generation,
    checks: codeChecks(generation.card, c),
  };

  if (grade) {
    try {
      result.grade = await gradeCard(c, generation.card);
    } catch (err) {
      result.gradeError = errorMessage(err);
    }
  }
  return result;
}

/** Runs `worker` over `items`, at most `limit` at a time, keeping the input order. */
async function mapLimit<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>) {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const i = next++;
      out[i] = await worker(items[i]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return out;
}

/** "." all checks passed, "F" a check failed, "E" generation failed, "g" grading failed. */
function progressMark(r: RunResult): string {
  if (r.error) return 'E';
  if (Object.values(r.checks ?? {}).some((ok) => !ok)) return 'F';
  if (r.gradeError) return 'g';
  return '.';
}

function git(cmd: string): string | null {
  try {
    return execSync(`git ${cmd}`, { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return null;
  }
}

function save(file: ResultsFile): string {
  mkdirSync(RESULTS_DIR, { recursive: true });
  const stamp = file.meta.startedAt.replace(/[:.]/g, '-').slice(0, 19);
  const slug = `${file.meta.set}-${file.meta.label}`.replace(/[^a-zA-Z0-9.-]+/g, '_');
  const url = new URL(`${stamp}-${slug}.json`, RESULTS_DIR);
  writeFileSync(url, JSON.stringify(file, null, 2) + '\n');
  return url.pathname;
}

async function main() {
  const opts = parseCli();
  const cases = pickCases(loadCases(), opts.set, opts.only);
  if (!cases.length) fail('No cases selected');

  // Run 1 of every case first, then run 2, …, so a stopped run still covers every case
  const jobs = Array.from({ length: opts.runs }, (_, i) =>
    cases.map((c) => ({ c, run: i + 1 })),
  ).flat();

  const startedAt = new Date().toISOString();
  const results: RunResult[] = [];

  const buildFile = (): ResultsFile => {
    const meta: RunMeta = {
      label: opts.label,
      note: opts.note ?? null,
      startedAt,
      finishedAt: new Date().toISOString(),
      gitCommit: git('rev-parse --short HEAD'),
      gitDirty: Boolean(git('status --porcelain')),
      set: opts.only?.length ? 'all' : opts.set,
      runsPerCase: opts.runs,
      caseIds: cases.map((c) => c.id),
      graded: opts.grade,
      models: [...new Set(results.flatMap((r) => r.generation?.model ?? []))],
      graderModels: [...new Set(results.flatMap((r) => r.grade?.model ?? []))],
    };
    return { meta, summary: summarize(results), results };
  };

  // Ctrl-C: keep what has finished so far
  process.once('SIGINT', () => {
    console.log(`\n\nStopped. Saved ${results.length} cards to ${save(buildFile())}`);
    process.exit(130);
  });

  console.log(
    `Running ${cases.length} cases × ${opts.runs} runs = ${jobs.length} cards ` +
      `(${opts.label}, ${opts.grade ? 'graded' : 'code checks only'})`,
  );

  const runJob = async ({ c, run }: (typeof jobs)[number]) => {
    const r = await runOne(c, run, opts.grade);
    results.push(r);
    process.stdout.write(progressMark(r));
  };

  // One card on its own first: parallel requests can't read a cache entry until the request that
  // writes it has started to answer
  await runJob(jobs[0]!);
  await mapLimit(jobs.slice(1), opts.concurrency, runJob);

  // Report in case order, not completion order
  const order = new Map(jobs.map((j, i) => [`${j.c.id}#${j.run}`, i]));
  results.sort((a, b) => order.get(`${a.caseId}#${a.run}`)! - order.get(`${b.caseId}#${b.run}`)!);

  const file = buildFile();
  console.log(`\n\n${formatSummary(file.summary)}`);
  console.log(`\nSaved ${save(file)}`);

  // Every card failed to generate: almost certainly a setup problem, so fail loudly
  if (file.summary.errors === file.summary.cards) process.exit(1);
}

await main();
