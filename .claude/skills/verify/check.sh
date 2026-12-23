#!/usr/bin/env bash
# Runs every vocab-coach gate, then lists test changes that need a closer look.
# Usage: bash .claude/skills/verify/check.sh [base-branch]   (default: main)
# Exits 0 when every gate passes and 1 when one fails. Flagged test changes do not change the exit code: review them.
set -uo pipefail
export PATH="$HOME/.local/bin:$PATH"
cd "$(git rev-parse --show-toplevel)" || exit 2

base_ref="${1:-main}"
if ! base="$(git merge-base HEAD "$base_ref" 2>/dev/null)"; then
  echo "Unknown base branch: $base_ref"
  exit 2
fi

status=0
summary=()
log="$(mktemp)"
trap 'rm -f "$log"' EXIT

gate() {
  local name="$1"
  shift
  echo "== $name: $*"
  if "$@" >"$log" 2>&1; then
    summary+=("PASS  $name")
  else
    summary+=("FAIL  $name")
    status=1
    tail -n 40 "$log"
  fi
}

gate typecheck pnpm typecheck
gate lint pnpm lint
gate tests pnpm test
grep -E '^ *(Test Files|Tests) ' "$log"

echo
echo "== Changes since $base_ref (merge base ${base:0:7})"
git diff --stat "$base"
untracked="$(git ls-files --others --exclude-standard)"
[ -n "$untracked" ] && printf 'untracked:\n%s\n' "$untracked" | sed 's/^/  /'

echo
echo "== Test changes to review (see reference.md)"
flags="$(
  {
    git diff --name-only --diff-filter=D "$base" -- '*.test.*' | sed 's/^/  deleted test file: /'
    git diff --name-only "$base" -- vitest.config.ts apps/api/src/evals/cases.json apps/api/src/evals/results \
      | sed 's/^/  changed: /'
    git diff -U0 "$base" | awk '
      /^--- a\// { file = substr($0, 7); next }
      /^\+\+\+ b\// { file = substr($0, 7); next }
      /^(---|\+\+\+) / { next }
      { line = substr($0, 2) }
      # Only code can skip a test or silence a check; docs (and this script) merely mention them.
      file !~ /\.(ts|tsx|js|jsx|mjs|cjs)$/ { next }
      /^\+/ && line ~ /\.(skip|only|todo|skipIf|runIf)[(`]|(^|[^A-Za-z])x(it|test|describe)\(/ { print "  added: " file ": " line; next }
      /^\+/ && line ~ /eslint-disable|@ts-ignore|@ts-expect-error|as any([^A-Za-z]|$)|as unknown as/ { print "  added: " file ": " line; next }
      file !~ /\.test\./ { next }
      /^-/ && line ~ /(^|[^A-Za-z.])(it|test|describe)(\.each)?[(`]|expect\(/ { print "  removed: " file ": " line }
    '
  }
)"
if [ -n "$flags" ]; then echo "$flags"; else echo "  nothing flagged"; fi

echo
echo "== Summary"
printf '%s\n' "${summary[@]}"
exit "$status"
