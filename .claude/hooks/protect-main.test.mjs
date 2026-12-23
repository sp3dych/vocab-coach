import { describe, expect, it } from 'vitest';
import { findMainPush, splitCommands } from './protect-main.mjs';

const fakeGit = (branch, pushTarget = branch ? `origin/${branch}` : null) => ({
  currentBranch: () => branch,
  pushTarget: () => pushTarget,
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
