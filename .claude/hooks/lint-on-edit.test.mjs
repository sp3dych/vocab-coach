import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { commandsFor, lint } from './lint-on-edit.mjs';

const root = '/repo';

describe('commandsFor', () => {
  it('runs ESLint and Prettier on code', () => {
    expect(commandsFor('apps/web/src/deck.ts', root).map(([program]) => program)).toEqual([
      'node_modules/.bin/eslint',
      'node_modules/.bin/prettier',
    ]);
  });

  it('takes absolute paths inside the project', () => {
    const [eslint] = commandsFor('/repo/apps/api/src/app.ts', root);
    expect(eslint.at(-1)).toBe(path.join('apps', 'api', 'src', 'app.ts'));
  });

  it('runs only Prettier on files ESLint does not check', () => {
    expect(commandsFor('README.md', root).map(([program]) => program)).toEqual([
      'node_modules/.bin/prettier',
    ]);
  });

  it.each(['/tmp/scratch.ts', '../other-repo/a.ts', 'node_modules/pkg/index.js'])(
    'skips %s',
    (file) => {
      expect(commandsFor(file, root)).toEqual([]);
    },
  );
});

describe('lint', () => {
  it('returns null when every command passes', () => {
    expect(lint([['eslint'], ['prettier']], root, () => ({ status: 0, output: '' }))).toBeNull();
  });

  it('reports every failing command with its output', () => {
    const run = ([program]) =>
      program.endsWith('eslint')
        ? { status: 1, output: "'x' is assigned a value but never used" }
        : { status: 0, output: '' };
    const message = lint(
      [
        ['node_modules/.bin/eslint', 'apps/web/a.ts'],
        ['node_modules/.bin/prettier', 'apps/web/a.ts'],
      ],
      root,
      run,
    );
    expect(message).toContain('$ eslint apps/web/a.ts');
    expect(message).toContain('never used');
    expect(message).not.toContain('prettier');
  });
});

describe('the hook script', () => {
  const script = fileURLToPath(new URL('./lint-on-edit.mjs', import.meta.url));
  const projectDir = path.resolve(path.dirname(script), '../..');
  const run = (input) =>
    spawnSync(process.execPath, [script], {
      input: JSON.stringify(input),
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
    });

  // A real file in the project, so ESLint and Prettier use the project's config. Removed after the tests.
  const fixtureDir = fs.mkdtempSync(path.join(projectDir, '.lint-on-edit-test-'));
  afterAll(() => fs.rmSync(fixtureDir, { recursive: true, force: true }));

  it('passes a clean file in the project', () => {
    const result = run({ tool_input: { file_path: script } });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('blocks (exit 2) with ESLint and Prettier output on a bad file', () => {
    const file = path.join(fixtureDir, 'bad.ts');
    fs.writeFileSync(file, 'const unused   = 1\n');
    const result = run({ tool_input: { file_path: file } });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('no-unused-vars');
    expect(result.stderr).toContain('$ prettier');
  });

  it('ignores a call without a file, a missing file and a file outside the project', () => {
    expect(run({ tool_input: {} }).status).toBe(0);
    expect(run({ tool_input: { file_path: path.join(fixtureDir, 'gone.ts') } }).status).toBe(0);
    const outside = path.join(os.tmpdir(), `lint-on-edit-${process.pid}.ts`);
    fs.writeFileSync(outside, 'const unused   = 1\n');
    try {
      expect(run({ tool_input: { file_path: outside } }).status).toBe(0);
    } finally {
      fs.rmSync(outside, { force: true });
    }
  });
});
