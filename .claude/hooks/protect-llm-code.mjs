// PreToolUse hook: blocks Claude from editing the hand-written Claude API code.
// Exit 2 blocks the tool call and shows stderr to Claude.
import path from 'node:path';

const PROTECTED_DIRS = ['apps/api/src/llm/'];
const PROTECTED_FILES = ['apps/api/src/evals/grade.ts'];

// A crash would exit 1, which lets the edit through. Fail closed instead: exit 2 blocks it.
try {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;

  const input = JSON.parse(raw);
  const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
  if (!target) process.exit(0);

  const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
  // macOS file systems are case-insensitive, so compare in lower case.
  const rel = path
    .relative(root, path.resolve(root, target))
    .split(path.sep)
    .join('/')
    .toLowerCase();

  const isProtected =
    PROTECTED_DIRS.some((dir) => rel.startsWith(dir.toLowerCase())) ||
    PROTECTED_FILES.some((file) => rel === file.toLowerCase());

  if (isProtected) {
    console.error(
      `Blocked: ${rel} is Claude API code that the author writes by hand (see CLAUDE.md). ` +
        'Give hints, link docs.claude.com, or review the code instead of editing it.',
    );
    process.exit(2);
  }
} catch (error) {
  console.error(
    `Blocked: protect-llm-code could not check this edit (${error?.message ?? error}). ` +
      'Fix the hook in .claude/hooks/protect-llm-code.mjs.',
  );
  process.exit(2);
}
