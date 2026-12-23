import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./protect-llm-code.mjs', import.meta.url));
const root = '/repo';
const run = (stdin) =>
  spawnSync(process.execPath, [script], {
    input: stdin,
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
  });
const edit = (filePath) => run(JSON.stringify({ tool_input: { file_path: filePath } }));

describe('protect-llm-code', () => {
  it.each([
    '/repo/apps/api/src/llm/client.ts',
    'apps/api/src/llm/prompts.ts',
    '/repo/apps/api/src/evals/grade.ts',
    '/repo/Apps/API/src/LLM/client.ts',
  ])('blocks an edit to %s', (filePath) => {
    const result = edit(filePath);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('writes by hand');
  });

  it.each([
    '/repo/apps/api/src/evals/checks.ts',
    '/repo/apps/api/src/routes/explain.ts',
    '/repo/apps/web/src/llm/view.tsx',
  ])('allows an edit to %s', (filePath) => {
    expect(edit(filePath).status).toBe(0);
  });

  it('blocks (exit 2) instead of crashing with exit 1, which would let the edit through', () => {
    const result = run('not json');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('could not check');
  });
});
