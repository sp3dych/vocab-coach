// PreToolUse hook: blocks Claude from pushing to main directly. Changes reach main through a pull request.
// Exit 2 blocks the tool call and shows stderr to Claude.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const PROTECTED_BRANCHES = ['main'];

// Programs that run the command after them, e.g. `env FOO=1 git push`.
const WRAPPERS = new Set(['sudo', 'env', 'command', 'exec', 'time', 'nohup', 'nice']);
// git options before the subcommand that take the next token as their value.
const GIT_VALUE_OPTS = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--config-env',
]);
// Shells whose -c option runs the next word as a script.
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);
// git checkout/switch options that create a branch and move to it.
const NEW_BRANCH_OPTS = new Set(['-b', '-B', '-c', '-C', '--create', '--force-create', '--orphan']);
// git push options that take the next token as their value.
const PUSH_VALUE_OPTS = new Set(['--repo', '-o', '--push-option', '--receive-pack', '--exec']);

/** Returns the index of the `)` that closes the `(` at `open`. */
function matchingParen(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return text.length;
}

/** Returns the commands inside every $(…) and `…` in text: the shell runs those even within double quotes. */
function substitutions(text) {
  const found = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
    } else if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      if (end === -1) break;
      found.push(text.slice(i + 1, end));
      i = end;
    } else if (text[i] === '$' && text[i + 1] === '(') {
      const end = matchingParen(text, i + 1);
      found.push(text.slice(i + 2, end));
      i = end;
    }
  }
  return found;
}

/**
 * Removes heredoc bodies (the lines between `<<EOF` and `EOF`), which are input text, not commands.
 * An unquoted delimiter (<<EOF) still runs the $(…) and `…` in its body, so those are kept as commands;
 * a quoted one (<<'EOF', <<"EOF", <<\EOF) runs nothing.
 */
export function stripHeredocs(command) {
  const lines = command.split('\n');
  const out = [];
  for (let n = 0; n < lines.length; n++) {
    out.push(lines[n]);
    const docs = lines[n].matchAll(
      /(?<!<)<<(?!<)(-?)[ \t]*(?:'([^']*)'|"([^"]*)"|(\\?)([^\s;&|()<>'"]+))/g,
    );
    for (const [, stripTabs, single, double, backslash, bare] of [...docs]) {
      const delimiter = single ?? double ?? bare;
      const body = [];
      for (n++; n < lines.length; n++) {
        if ((stripTabs ? lines[n].replace(/^\t+/, '') : lines[n]) === delimiter) break;
        body.push(lines[n]);
      }
      if (bare !== undefined && !backslash) out.push(...substitutions(body.join('\n')));
    }
  }
  return out.join('\n');
}

/** Splits a shell command into simple commands, each a list of words with quotes removed. */
export function splitCommands(input) {
  const command = stripHeredocs(input);
  const commands = [];
  let words = [];
  let word = '';
  let inWord = false;
  const endWord = () => {
    if (inWord) words.push(word);
    word = '';
    inWord = false;
  };
  const endCommand = () => {
    endWord();
    if (words.length) commands.push(words);
    words = [];
  };

  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (c === "'") {
      const end = command.indexOf("'", i + 1);
      word += command.slice(i + 1, end === -1 ? undefined : end);
      inWord = true;
      i = end === -1 ? command.length : end;
    } else if (c === '"') {
      inWord = true;
      let end = i + 1;
      while (end < command.length && command[end] !== '"') {
        if (command[end] === '\\') end += 2;
        else if (command[end] === '$' && command[end + 1] === '(')
          end = matchingParen(command, end + 1) + 1;
        else if (command[end] === '`') end = command.indexOf('`', end + 1) + 1 || command.length;
        else end++;
      }
      const raw = command.slice(i + 1, end);
      word += raw.replace(/\\(["\\$`])/g, '$1');
      for (const sub of substitutions(raw)) commands.push(...splitCommands(sub));
      i = end;
    } else if (c === '\\') {
      if (command[i + 1] !== '\n') word += command[i + 1] ?? '';
      inWord = inWord || command[i + 1] !== '\n';
      i++;
    } else if (c === '#' && !inWord) {
      while (i < command.length && command[i] !== '\n') i++;
      endCommand();
    } else if (';&|\n()`'.includes(c) || (c === '$' && command[i + 1] === '(')) {
      endCommand();
    } else if (/\s/.test(c)) {
      endWord();
    } else {
      word += c;
      inWord = true;
    }
  }
  endCommand();
  return commands;
}

/** Strips refs/heads/ or heads/ so a ref compares as a branch name. */
function branchName(ref) {
  return ref.replace(/^refs\/heads\//, '').replace(/^heads\//, '');
}

function isProtected(ref) {
  if (!ref) return false;
  if (ref.includes('*')) {
    const pattern = new RegExp('^' + ref.split('*').map(escapeRegExp).join('.*') + '$');
    return PROTECTED_BRANCHES.some((b) => pattern.test(`refs/heads/${b}`) || pattern.test(b));
  }
  return PROTECTED_BRANCHES.includes(branchName(ref));
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Returns why `git push <args>` run in `dir` would update a protected branch, or null if it would not.
 * `git` answers questions about the repository: { currentBranch(dir), pushTarget(dir), previousBranch(dir) }.
 * `switchedTo` lists branches an earlier part of the same command checks out: the push may run on any of them.
 */
export function checkPush(args, dir, git, switchedTo = []) {
  const onProtected = () => [git.currentBranch(dir), ...switchedTo].some(isProtected);
  const positional = [];
  let pushesEverything = false;
  let deleting = false;
  let tags = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--') {
      positional.push(...args.slice(i + 1));
      break;
    }
    if (PUSH_VALUE_OPTS.has(arg)) {
      if (arg === '--repo') positional.unshift(args[i + 1]);
      i++;
    } else if (arg.startsWith('--repo=')) {
      positional.unshift(arg.slice('--repo='.length));
    } else if (['--all', '--branches', '--mirror'].includes(arg)) {
      pushesEverything = true;
    } else if (
      arg === '--delete' ||
      (/^-[a-zA-Z0-9]+$/.test(arg) && !arg.startsWith('-o') && arg.includes('d'))
    ) {
      deleting = true;
    } else if (arg === '--tags') {
      tags = true;
    } else if (!arg.startsWith('-')) {
      positional.push(arg);
    }
  }

  if (pushesEverything) return 'it pushes every branch, main included';

  const refspecs = positional.slice(1);
  if (refspecs.length === 0) {
    if (tags || deleting) return null;
    // A bare `git push` or `git push <remote>` pushes the current branch to its push target
    // (@{push}, e.g. origin/main). Block it when either end is a protected branch.
    const target = git.pushTarget(dir)?.replace(/^[^/]+\//, '');
    if (isProtected(target) || onProtected()) {
      return 'the current branch pushes to main';
    }
    return null;
  }

  for (const refspec of refspecs) {
    const spec = refspec.replace(/^\+/, '');
    let dst;
    if (deleting) dst = spec;
    else if (spec.includes(':')) dst = spec.slice(spec.indexOf(':') + 1) || null;
    else dst = spec;
    if (dst === 'HEAD' || dst === '@') {
      if (onProtected()) return `refspec "${refspec}" pushes the current branch, main`;
      continue;
    }
    if (isProtected(dst))
      return `refspec "${refspec}" ${deleting || spec.startsWith(':') ? 'deletes' : 'updates'} main`;
  }
  return null;
}

/**
 * Returns the branch `git checkout|switch <args>` moves to, or null when it moves to none we can name
 * (`git checkout <tree> -- <files>` restores files and stays on the branch).
 */
function switchTarget(subcommand, args, dir, git) {
  if (subcommand === 'checkout' && args.includes('--')) return null;
  for (let i = 0; i < args.length; i++) {
    if (NEW_BRANCH_OPTS.has(args[i])) return args[i + 1] ?? null;
    if (args[i].startsWith('-') && args[i] !== '-') continue;
    return args[i] === '-' ? (git.previousBranch?.(dir) ?? null) : args[i];
  }
  return null;
}

/** Returns the reason the shell command would push to a protected branch, or null. */
export function findMainPush(command, cwd, git) {
  if (!/\bpush\b/.test(command)) return null;
  return scan(command, { dir: cwd, switchedTo: [] }, git);
}

function scan(command, state, git) {
  for (let words of splitCommands(command)) {
    while (words.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0]) || WRAPPERS.has(words[0]))) {
      words = words.slice(1);
    }
    if (!words.length) continue;

    if (words[0] === 'cd') {
      const to = (words[1] ?? '~').replace(/^~(?=$|\/)/, os.homedir());
      if (to !== '-') state.dir = path.resolve(state.dir, to);
      continue;
    }

    // `bash -c "<script>"` and `eval "<script>"` run a script given as text: check that text too.
    // It runs in a child shell, so its `cd` and `checkout` don't carry over to the rest of the command.
    const program = path.basename(words[0]);
    const flag = SHELLS.has(program)
      ? words.findIndex((w) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(w))
      : -1;
    const script =
      program === 'eval' ? words.slice(1).join(' ') : flag > 0 ? words[flag + 1] : null;
    if (script) {
      const reason = scan(script, { dir: state.dir, switchedTo: [...state.switchedTo] }, git);
      if (reason) return reason;
      continue;
    }
    if (program !== 'git') continue;

    let gitDir = state.dir;
    let i = 1;
    while (i < words.length && words[i].startsWith('-')) {
      if (words[i] === '-C') gitDir = path.resolve(gitDir, words[i + 1] ?? '.');
      i += GIT_VALUE_OPTS.has(words[i]) ? 2 : 1;
    }
    const subcommand = words[i];
    const args = words.slice(i + 1);

    if (subcommand === 'checkout' || subcommand === 'switch') {
      const target = switchTarget(subcommand, args, gitDir, git);
      if (target) state.switchedTo.push(target);
      continue;
    }
    if (subcommand !== 'push') continue;

    const reason = checkPush(args, gitDir, git, state.switchedTo);
    if (reason) return reason;
  }
  return null;
}

function runGit(dir, args) {
  try {
    return (
      execFileSync('git', ['-C', dir, ...args], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim() || null
    );
  } catch {
    return null;
  }
}

export const realGit = {
  currentBranch: (dir) => runGit(dir, ['symbolic-ref', '--short', '-q', 'HEAD']),
  pushTarget: (dir) =>
    runGit(dir, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{push}']),
  previousBranch: (dir) => runGit(dir, ['rev-parse', '--abbrev-ref', '@{-1}']),
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // A crash would exit 1, which lets the command run. Fail closed instead: exit 2 blocks it.
  try {
    let raw = '';
    for await (const chunk of process.stdin) raw += chunk;

    const input = JSON.parse(raw);
    const command = input.tool_input?.command;
    if (typeof command !== 'string') process.exit(0);

    const cwd = input.cwd ?? process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
    const reason = findMainPush(command, cwd, realGit);
    if (reason) {
      console.error(
        `Blocked: this command pushes to main directly (${reason}). ` +
          'Commit on a feature branch, push that branch and open a pull request instead.',
      );
      process.exit(2);
    }
  } catch (error) {
    console.error(
      `Blocked: protect-main could not check this command (${error?.message ?? error}). ` +
        'Fix the hook in .claude/hooks/protect-main.mjs, or run the command yourself.',
    );
    process.exit(2);
  }
}
