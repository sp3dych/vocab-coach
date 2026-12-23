// PostToolUse hook: runs ESLint and Prettier on the file Claude just edited.
// The edit has already happened; exit 2 sends stderr back to Claude so it fixes the problems in its next step.
// Typecheck is not here: mid-refactor it fails on files Claude has yet to edit. The Stop hook runs it instead.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const ESLINT_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.ts',
  '.mts',
  '.cts',
  '.tsx',
]);

/** Returns the lint commands for a file, as [program, ...args] relative to root, or [] when it is not ours to check. */
export function commandsFor(file, root) {
  const rel = path.relative(root, path.resolve(root, file));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return [];
  if (rel.split(path.sep).includes('node_modules')) return [];

  const commands = [];
  if (ESLINT_EXTENSIONS.has(path.extname(rel).toLowerCase())) {
    commands.push(['node_modules/.bin/eslint', '--no-warn-ignored', rel]);
  }
  // --ignore-unknown skips file types Prettier cannot format; .prettierignore still applies to a named file.
  commands.push([
    'node_modules/.bin/prettier',
    '--check',
    '--ignore-unknown',
    '--log-level',
    'warn',
    rel,
  ]);
  return commands;
}

/** Runs the commands and returns a message listing every failure, or null when all pass. */
export function lint(commands, root, run = defaultRun) {
  const failures = [];
  for (const command of commands) {
    const { status, output } = run(command, root);
    if (status !== 0)
      failures.push(
        `$ ${[path.basename(command[0]), ...command.slice(1)].join(' ')}\n${output}`.trim(),
      );
  }
  return failures.length ? failures.join('\n\n') : null;
}

function defaultRun([program, ...args], root) {
  const result = spawnSync(path.join(root, program), args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  });
  return {
    status: result.status ?? 1,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}`.trim(),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    let raw = '';
    for await (const chunk of process.stdin) raw += chunk;

    const input = JSON.parse(raw);
    const file = input.tool_input?.file_path;
    if (typeof file !== 'string') process.exit(0);

    const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
    if (!fs.existsSync(path.resolve(root, file))) process.exit(0);

    const failures = lint(commandsFor(file, root), root);
    if (failures) {
      console.error(
        `Lint failed on ${path.relative(root, path.resolve(root, file))}. Fix it now. ` +
          'For formatting, run `pnpm exec prettier --write <file>`, then read the file again before editing it.\n\n' +
          failures,
      );
      process.exit(2);
    }
  } catch (error) {
    // Non-blocking: the edit already happened, and the Stop hook and CI still check the code.
    console.error(`lint-on-edit could not run (${error?.message ?? error}).`);
    process.exit(1);
  }
}
