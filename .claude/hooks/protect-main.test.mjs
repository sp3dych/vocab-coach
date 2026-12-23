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
