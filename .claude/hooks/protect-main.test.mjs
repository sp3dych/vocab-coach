import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findMainPush, splitCommands } from './protect-main.mjs';

const fakeGit = (branch, pushTarget = branch ? `origin/${branch}` : null, previous = null) => ({
  currentBranch: () => branch,
  pushTarget: () => pushTarget,
  previousBranch: () => previous,
});

const onFeature = fakeGit('feature/x');
const onMain = fakeGit('main');

describe('splitCommands', () => {
  it('splits on shell operators and removes quotes', () => {
    expect(splitCommands(`cd "a b" && git push 'origin' main; echo $(git push)`)).toEqual([
      ['cd', 'a b'],
      ['git', 'push', 'origin', 'main'],
      ['echo'],
      ['git', 'push'],
    ]);
  });
});

describe('heredocs', () => {
  const prBody = [
    `gh pr create --title "chore: add hook" --body-file - <<'EOF'`,
    'Blocks `git push origin main` and "quoted" text.',
    '$(git push origin main)',
    'EOF',
  ].join('\n');
  const commitMessage = [
    `git commit -m "$(cat <<'EOF'`,
    'fix: never run "git push origin main"',
    '',
    'Co-Authored-By: Claude',
    'EOF',
    ')"',
  ].join('\n');

  it.each([
    ['a PR body behind a quoted delimiter', prBody],
    ['a commit message in "$(cat <<\'EOF\' …)"', commitMessage],
    ['a "double-quoted" delimiter', 'cat <<"EOF"\n`git push origin main`\nEOF'],
    ['a backslash delimiter', 'cat <<\\EOF\n$(git push origin main)\nEOF'],
    [
      'plain body text behind an unquoted delimiter',
      'cat <<EOF > notes.md\ngit push origin main\nEOF',
    ],
    ['a <<- delimiter indented with tabs', 'cat <<-END\n\tgit push origin main\n\tEND'],
  ])('ignores %s', (_, command) => {
    expect(findMainPush(command, '/repo', onFeature)).toBeNull();
  });

  it.each([
    ['a push after the heredoc ends', `${prBody}\ngit push origin main`],
    ['a push on the line that opens the heredoc', "cat <<'EOF' && git push origin main\ntext\nEOF"],
    ['$(…) in a body behind an unquoted delimiter', 'cat <<EOF\n$(git push origin main)\nEOF'],
    ['`…` in a body behind an unquoted delimiter', 'cat <<EOF\n`git push origin main`\nEOF'],
  ])('still blocks %s', (_, command) => {
    expect(findMainPush(command, '/repo', onFeature)).not.toBeNull();
  });
});

describe('findMainPush', () => {
  it.each([
    'git push origin main',
    'git push origin +main',
    'git push -f origin main',
    'git push origin HEAD:main',
    'git push origin feature/x:refs/heads/main',
    'git push origin :main',
    'git push --delete origin main',
    'git push origin main --force-with-lease',
    'git push --all origin',
    'git push --mirror',
    'git push origin "refs/heads/*:refs/heads/*"',
    'git -C ../other push origin main',
    'GIT_TRACE=1 git push origin main',
    'pnpm test && git push origin main',
    '/usr/bin/git push origin main',
    'git push --repo=origin main',
    'echo "$(git push origin main)"',
    'echo "done: `git push origin main`"',
  ])('blocks `%s` from a feature branch', (command) => {
    expect(findMainPush(command, '/repo', onFeature)).not.toBeNull();
  });

  it.each([
    'git push',
    'git push origin',
    'git push -u origin',
    'git push --force-with-lease',
    'git push origin HEAD',
  ])('blocks `%s` while on main', (command) => {
    expect(findMainPush(command, '/repo', onMain)).not.toBeNull();
  });

  it('blocks a bare push from a branch whose push target is main', () => {
    expect(findMainPush('git push', '/repo', fakeGit('feature/x', 'origin/main'))).not.toBeNull();
  });

  it.each([
    'git push',
    'git push -u origin feature/x',
    'git push origin HEAD',
    'git push origin main:feature/x',
    'git push origin feature/main',
    'git push origin maintenance',
    'git push --delete origin feature/x',
    'git status && git log --oneline',
    'echo "do not push to main"',
    'git commit -m "push origin main"',
  ])('allows `%s` from a feature branch', (command) => {
    expect(findMainPush(command, '/repo', onFeature)).toBeNull();
  });

  it.each([
    'git push --tags',
    'git push origin --tags',
    'git push origin v1.0.0',
    'git fetch origin main',
  ])('allows `%s` while on main', (command) => {
    expect(findMainPush(command, '/repo', onMain)).toBeNull();
  });

  it('asks git about the directory the push runs in', () => {
    const dirs = [];
    const git = {
      currentBranch: (dir) => (dirs.push(dir), 'feature/x'),
      pushTarget: (dir) => (dirs.push(dir), 'origin/feature/x'),
    };
    findMainPush('cd apps && git -C ../packages push', '/repo', git);
    expect(dirs).toEqual(['/repo/packages', '/repo/packages']);
  });
});

describe('a branch switch earlier in the same command', () => {
  it.each([
    'git checkout main && git push',
    'git switch main && git push',
    'git checkout main; git push origin HEAD',
    'git checkout -q main && git push origin',
    'git checkout -b hotfix && git checkout main && git push',
    'git switch -c hotfix && git switch main && git push --force',
  ])('blocks `%s` from a feature branch', (command) => {
    expect(findMainPush(command, '/repo', onFeature)).not.toBeNull();
  });

  it('blocks `git checkout - && git push` when the previous branch is main', () => {
    const git = fakeGit('feature/x', 'origin/feature/x', 'main');
    expect(findMainPush('git checkout - && git push', '/repo', git)).not.toBeNull();
  });

  it.each([
    'git checkout -b feature/y && git push -u origin feature/y',
    'git switch -c feature/y && git push -u origin HEAD',
    'git checkout src/app.ts && git push',
    'git checkout main -- src/app.ts && git push',
    'git switch main && git pull',
    'git checkout - && git push',
  ])('allows `%s` from a feature branch', (command) => {
    expect(findMainPush(command, '/repo', onFeature)).toBeNull();
  });
});

describe('scripts run by another shell', () => {
  it.each([
    'bash -c "git push origin main"',
    "sh -c 'git push origin main'",
    'zsh -c "cd /repo && git push origin main"',
    'bash -lc "git push origin main"',
    '/bin/bash -c "git push origin main"',
    'eval "git push origin main"',
    'eval git push origin main',
    'bash -c "git checkout main && git push"',
    'env FOO=1 bash -c "git push origin main"',
  ])('blocks `%s`', (command) => {
    expect(findMainPush(command, '/repo', onFeature)).not.toBeNull();
  });

  it.each([
    'bash -c "git push origin feature/x"',
    'bash scripts/push.sh',
    'bash -c "echo push to main"',
    'eval "git push -u origin feature/x"',
  ])('allows `%s`', (command) => {
    expect(findMainPush(command, '/repo', onFeature)).toBeNull();
  });
});

describe('when the hook itself fails', () => {
  const script = fileURLToPath(new URL('./protect-main.mjs', import.meta.url));
  const run = (stdin) => spawnSync(process.execPath, [script], { input: stdin, encoding: 'utf8' });

  it('blocks (exit 2) instead of crashing with exit 1, which would let the command run', () => {
    const result = run('not json');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('could not check');
  });

  it('allows a tool call that has no command', () => {
    expect(run(JSON.stringify({ tool_input: {} })).status).toBe(0);
  });

  it('blocks a real push to main end to end', () => {
    const input = { cwd: '/', tool_input: { command: 'git push origin main' } };
    expect(run(JSON.stringify(input)).status).toBe(2);
  });
});
