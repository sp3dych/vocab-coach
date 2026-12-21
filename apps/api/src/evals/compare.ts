import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { Rate } from './summary';
import type { ResultsFile } from './types';

const fmtPct = (r?: Rate) => (r ? `${(r.rate * 100).toFixed(0)}%` : '-');
const fmtDelta = (d: number | null, digits = 0, unit = '') =>
  d === null ? '' : `${d > 0 ? '+' : ''}${d.toFixed(digits)}${unit}`;

/** Side-by-side report of two results files: A is the baseline, B the new setup. */
export function formatComparison(a: ResultsFile, b: ResultsFile): string {
  const lines: string[] = [];
  const nameA = `A: ${a.meta.label}`;
  const nameB = `B: ${b.meta.label}`;

  // Warn when the two runs are not comparable
  const warnings: string[] = [];
  const idsA = new Set(a.meta.caseIds);
  const idsB = new Set(b.meta.caseIds);
  const onlyA = [...idsA].filter((id) => !idsB.has(id));
  const onlyB = [...idsB].filter((id) => !idsA.has(id));
  if (onlyA.length || onlyB.length) {
    warnings.push(
      `Different cases (only in A: ${onlyA.join(', ') || 'none'}; only in B: ${onlyB.join(', ') || 'none'})`,
    );
  }
  if (a.meta.runsPerCase !== b.meta.runsPerCase) {
    warnings.push(`Different runs per case (${a.meta.runsPerCase} vs ${b.meta.runsPerCase})`);
  }
  const judgeA = a.meta.graderModels.join(',');
  const judgeB = b.meta.graderModels.join(',');
  if (judgeA && judgeB && judgeA !== judgeB) {
    warnings.push(`Different grader models (${judgeA} vs ${judgeB}): scores are not comparable`);
  }

  for (const [label, file] of [
    [nameA, a],
    [nameB, b],
  ] as const) {
    const m = file.meta;
    lines.push(
      `${label}  models=${m.models.join(',') || '?'}  ${m.startedAt.slice(0, 16)}  ` +
        `git=${m.gitCommit ?? '?'}${m.gitDirty ? '*' : ''}${m.note ? `  "${m.note}"` : ''}`,
    );
  }
  if (warnings.length) {
    lines.push('');
    for (const w of warnings) lines.push(`⚠ ${w}`);
  }

  const rows: [string, string, string, string][] = [];
  const sa = a.summary;
  const sb = b.summary;

  rows.push([
    'ALL CHECKS PASS',
    fmtPct(sa.allChecksPass),
    fmtPct(sb.allChecksPass),
    fmtDelta((sb.allChecksPass.rate - sa.allChecksPass.rate) * 100, 0, ' pts'),
  ]);
  const checkNames = [...new Set([...Object.keys(sa.checks), ...Object.keys(sb.checks)])].sort();
  for (const name of checkNames) {
    const ra = sa.checks[name];
    const rb = sb.checks[name];
    rows.push([
      `  ${name}`,
      fmtPct(ra),
      fmtPct(rb),
      ra && rb ? fmtDelta((rb.rate - ra.rate) * 100, 0, ' pts') : '',
    ]);
  }

  const scoreNames = [...new Set([...Object.keys(sa.scores), ...Object.keys(sb.scores)])];
  for (const name of scoreNames) {
    const xa = sa.scores[name]?.mean;
    const xb = sb.scores[name]?.mean;
    rows.push([
      `${name} (mean)`,
      xa?.toFixed(2) ?? '-',
      xb?.toFixed(2) ?? '-',
      xa !== undefined && xb !== undefined ? fmtDelta(xb - xa, 2) : '',
    ]);
  }

  const ratio = (x: number, y: number) => (x > 0 ? `×${(y / x).toFixed(2)}` : '');
  rows.push([
    'cost / card',
    `$${sa.cost.perCardUsd.toFixed(5)}`,
    `$${sb.cost.perCardUsd.toFixed(5)}`,
    ratio(sa.cost.perCardUsd, sb.cost.perCardUsd),
  ]);
  rows.push([
    'output tokens / card',
    sa.tokens.meanOutput.toFixed(0),
    sb.tokens.meanOutput.toFixed(0),
    ratio(sa.tokens.meanOutput, sb.tokens.meanOutput),
  ]);
  rows.push([
    'latency p50',
    `${sa.latencyMs.p50} ms`,
    `${sb.latencyMs.p50} ms`,
    ratio(sa.latencyMs.p50, sb.latencyMs.p50),
  ]);
  rows.push(['errors', String(sa.errors), String(sb.errors), fmtDelta(sb.errors - sa.errors)]);

  const w = [0, 1, 2, 3].map((i) =>
    Math.max(...rows.map((r) => r[i]!.length), [' ', 'A', 'B', 'Δ'][i]!.length),
  );
  lines.push('');
  lines.push(`${''.padEnd(w[0]!)}  ${'A'.padStart(w[1]!)}  ${'B'.padStart(w[2]!)}  Δ`);
  for (const r of rows) {
    lines.push(`${r[0].padEnd(w[0]!)}  ${r[1].padStart(w[1]!)}  ${r[2].padStart(w[2]!)}  ${r[3]}`);
  }

  // Cases that changed: passed every run in one file but not in the other
  const passedAll = (f: ResultsFile) =>
    new Set(f.summary.cases.filter((c) => c.passedRuns === c.runs).map((c) => c.caseId));
  const okA = passedAll(a);
  const okB = passedAll(b);
  const shared = [...idsA].filter((id) => idsB.has(id));
  const regressions = shared.filter((id) => okA.has(id) && !okB.has(id));
  const improvements = shared.filter((id) => !okA.has(id) && okB.has(id));

  lines.push('');
  lines.push(`Regressions (${regressions.length}): ${regressions.join(', ') || 'none'}`);
  lines.push(`Improvements (${improvements.length}): ${improvements.join(', ') || 'none'}`);

  return lines.join('\n');
}

function load(path: string): ResultsFile {
  return JSON.parse(readFileSync(path, 'utf8')) as ResultsFile;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [pathA, pathB] = process.argv.slice(2);
  if (!pathA || !pathB) {
    console.error('Usage: pnpm eval:compare <baseline.json> <new.json>');
    process.exit(2);
  }
  console.log(formatComparison(load(pathA), load(pathB)));
}
