// Stop hook: Claude cannot end its turn while typecheck or tests fail.
// It blocks with JSON ({"decision": "block"}) on stdout and exit 0, not with exit 2, which can let Claude stop anyway.
// So stdout must hold nothing but that JSON.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const CHECKS = [
  ['pnpm', 'typecheck'],
  ['pnpm', 'test'],
];
// The end of a failing check's output that goes back to Claude.
const MAX_OUTPUT = 4000;

/**
 * Decides what the hook does at the end of a turn.
 * - The code is unchanged since the checks last passed: let Claude stop without running them again.
 * - The checks fail: block and give Claude the output, unless Claude was already sent back for this exact code
 *   (stop_hook_active) and changed nothing. Then let it stop, so the turn cannot loop forever, and tell the user.
 */
export function decide({ stopHookActive, fingerprint, cache, runChecks }) {
  if (fingerprint && cache.passed === fingerprint) return { output: null, cache };

  const failure = runChecks();
  if (!failure) return { output: null, cache: { passed: fingerprint } };

  if (stopHookActive && fingerprint && cache.failed === fingerprint) {
    return {
      output: {
        systemMessage:
          `Stop gate: \`${failure.command}\` still fails and Claude changed nothing since the last block, ` +
          'so it was let stop. Check the failure before trusting this turn.',
      },
      cache: { failed: fingerprint },
    };
  }
  return {
    output: {
      decision: 'block',
      reason:
        `\`${failure.command}\` failed, so this turn is not done. Fix the cause (do not weaken or skip a test), ` +
        `then finish.\n\n${failure.output}`,
    },
    cache: { failed: fingerprint },
  };
}

/** Hashes HEAD, the diff against it and every untracked file, so any change to the code gives a new value. */
export function fingerprint(root) {
  const git = (...args) =>
    execFileSync('git', ['-C', root, ...args], {
      encoding: 'buffer',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 256 * 1024 * 1024,
    });
  const hash = createHash('sha256');
  hash.update(git('rev-parse', 'HEAD'));
  hash.update(git('diff', 'HEAD', '--binary'));
  const untracked = git('ls-files', '--others', '--exclude-standard', '-z').toString().split('\0');
  for (const file of untracked.filter(Boolean)) {
    hash.update(`\0${file}\0`);
    try {
      hash.update(fs.readFileSync(path.join(root, file)));
    } catch {
      // Deleted or unreadable since git listed it: its name still counts.
    }
  }
  return hash.digest('hex');
}

/** Runs the checks in order and returns the first failure, or null when all pass. */
export function runChecks(root, checks = CHECKS) {
  // pnpm lives in ~/.local/bin on the author's Mac, which a hook's PATH may not include.
  const env = {
    ...process.env,
    PATH: `${path.join(os.homedir(), '.local/bin')}${path.delimiter}${process.env.PATH ?? ''}`,
    FORCE_COLOR: '0',
    NO_COLOR: '1',
  };
  for (const [program, ...args] of checks) {
    const result = spawnSync(program, args, { cwd: root, env, encoding: 'utf8' });
    if (result.status !== 0) {
      const text =
        `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}`.trim();
      return {
        command: [program, ...args].join(' '),
        output: text.length > MAX_OUTPUT ? `…\n${text.slice(-MAX_OUTPUT)}` : text,
      };
    }
  }
  return null;
}

export function cacheFile(root) {
  const key = createHash('sha256').update(root).digest('hex').slice(0, 16);
  return path.join(os.tmpdir(), `vocab-coach-gate-stop-${key}.json`);
}

function readCache(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let stopHookActive = false;
  try {
    let raw = '';
    for await (const chunk of process.stdin) raw += chunk;
    const input = JSON.parse(raw);
    stopHookActive = input.stop_hook_active === true;

    const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
    const file = cacheFile(root);
    const result = decide({
      stopHookActive,
      fingerprint: fingerprint(root),
      cache: readCache(file),
      runChecks: () => runChecks(root),
    });
    fs.writeFileSync(file, JSON.stringify(result.cache));
    if (result.output) process.stdout.write(JSON.stringify(result.output));
  } catch (error) {
    // A crash would let Claude stop unchecked. Block once instead; if Claude was already sent back, tell the user.
    const message = `gate-stop could not run the checks (${error?.message ?? error})`;
    process.stdout.write(
      JSON.stringify(
        stopHookActive
          ? { systemMessage: `Stop gate: ${message}. The turn ended unchecked.` }
          : {
              decision: 'block',
              reason: `${message}. Run \`pnpm typecheck\` and \`pnpm test\` yourself before finishing.`,
            },
      ),
    );
  }
  process.exit(0);
}
