import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { cacheFile, decide, fingerprint, runChecks } from './gate-stop.mjs';

const pass = () => null;
const fail = () => ({ command: 'pnpm test', output: 'FAIL deck.test.ts > groups by book' });

describe('decide', () => {
  it('lets Claude stop without running the checks when the code passed them already', () => {
    let ran = false;
    const result = decide({
      stopHookActive: false,
      fingerprint: 'abc',
      cache: { passed: 'abc' },
      runChecks: () => ((ran = true), null),
    });
    expect(ran).toBe(false);
    expect(result.output).toBeNull();
  });

  it('runs the checks when the code changed, and remembers a pass', () => {
    const result = decide({
      stopHookActive: false,
      fingerprint: 'new',
      cache: { passed: 'old' },
      runChecks: pass,
    });
    expect(result.output).toBeNull();
    expect(result.cache).toEqual({ passed: 'new' });
  });

  it('blocks with the failing output when a check fails', () => {
    const result = decide({
      stopHookActive: false,
      fingerprint: 'abc',
      cache: {},
      runChecks: fail,
    });
    expect(result.output.decision).toBe('block');
    expect(result.output.reason).toContain('`pnpm test` failed');
    expect(result.output.reason).toContain('groups by book');
    expect(result.cache).toEqual({ failed: 'abc' });
  });

  it('blocks again when Claude was sent back and changed the code, but it still fails', () => {
    const result = decide({
      stopHookActive: true,
      fingerprint: 'edited',
      cache: { failed: 'abc' },
      runChecks: fail,
    });
    expect(result.output.decision).toBe('block');
  });

  it('lets Claude stop and warns the user when it was sent back and changed nothing', () => {
    const result = decide({
      stopHookActive: true,
      fingerprint: 'abc',
      cache: { failed: 'abc' },
      runChecks: fail,
    });
    expect(result.output.decision).toBeUndefined();
    expect(result.output.systemMessage).toContain('still fails');
  });

  it('blocks a first failure even when stop_hook_active is set by another Stop hook', () => {
    const result = decide({ stopHookActive: true, fingerprint: 'abc', cache: {}, runChecks: fail });
    expect(result.output.decision).toBe('block');
  });
});

describe('runChecks', () => {
  it('returns null when every check passes', () => {
    expect(runChecks(os.tmpdir(), [[process.execPath, '-e', '']])).toBeNull();
  });

  it('stops at the first failure and returns its command and output', () => {
    const checks = [
      [process.execPath, '-e', 'console.log("type error"); process.exit(1)'],
      [process.execPath, '-e', 'throw new Error("must not run")'],
    ];
    const failure = runChecks(os.tmpdir(), checks);
    expect(failure.output).toBe('type error');
    expect(failure.command.startsWith(process.execPath)).toBe(true);
  });

  it('keeps only the end of long output', () => {
    const failure = runChecks(os.tmpdir(), [
      [process.execPath, '-e', 'console.log("x".repeat(10000) + "END"); process.exit(1)'],
    ]);
    expect(failure.output.length).toBeLessThan(4100);
    expect(failure.output.endsWith('END')).toBe(true);
  });

  it('reports a program that cannot start as a failure', () => {
    expect(runChecks(os.tmpdir(), [['no-such-program-for-gate-stop']])).not.toBeNull();
  });
});

// Temporary git repos, so these tests never run the real checks (which would run this test file again).
const repos = [];
function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-stop-test-'));
  repos.push(dir);
  const git = (...args) =>
    execFileSync('git', [
      '-C',
      dir,
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.com',
      ...args,
    ]);
  git('init', '-q');
  fs.writeFileSync(path.join(dir, 'a.ts'), 'export const a = 1;\n');
  git('add', '.');
  git('commit', '-qm', 'init');
  return { dir, git };
}
afterEach(() => {
  for (const dir of repos.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(cacheFile(dir), { force: true });
  }
});

describe('fingerprint', () => {
  it('changes on an edit, a new untracked file and a commit, and comes back when an edit is undone', () => {
    const { dir, git } = makeRepo();
    const clean = fingerprint(dir);

    fs.writeFileSync(path.join(dir, 'a.ts'), 'export const a = 2;\n');
    const edited = fingerprint(dir);
    expect(edited).not.toBe(clean);

    fs.writeFileSync(path.join(dir, 'b.ts'), 'export const b = 1;\n');
    const untracked = fingerprint(dir);
    expect(untracked).not.toBe(edited);
    fs.writeFileSync(path.join(dir, 'b.ts'), 'export const b = 2;\n');
    expect(fingerprint(dir)).not.toBe(untracked);

    git('add', '.');
    git('commit', '-qm', 'more');
    const committed = fingerprint(dir);
    git('reset', '-q', '--soft', 'HEAD~1');
    expect(fingerprint(dir)).not.toBe(committed);

    // Drops the edit to a.ts and the staged b.ts.
    git('reset', '-q', '--hard', 'HEAD');
    expect(fingerprint(dir)).toBe(clean);
  });
});

describe('the hook script', () => {
  const script = fileURLToPath(new URL('./gate-stop.mjs', import.meta.url));
  const run = (stdin, dir) =>
    spawnSync(process.execPath, [script], {
      input: stdin,
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PROJECT_DIR: dir ?? '' },
    });

  it('blocks with JSON and exit 0 when it cannot read its input', () => {
    const result = run('not json');
    expect(result.status).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.decision).toBe('block');
    expect(output.reason).toContain('could not run the checks');
  });

  it('prints nothing and exits 0 when the code already passed', () => {
    const { dir } = makeRepo();
    fs.writeFileSync(cacheFile(dir), JSON.stringify({ passed: fingerprint(dir) }));
    const result = run(JSON.stringify({ stop_hook_active: false, cwd: dir }), dir);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
  });

  it('warns the user instead of blocking when it cannot check after Claude was sent back', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-stop-not-a-repo-'));
    repos.push(dir);
    const result = run(JSON.stringify({ stop_hook_active: true, cwd: dir }), dir);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).systemMessage).toContain('ended unchecked');
  });
});
