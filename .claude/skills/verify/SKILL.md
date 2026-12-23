---
name: verify
description: Verify a vocab-coach code change before calling it done. Use whenever you finish a feature, fix, refactor, migration or config change, before you say it works, commit, push or open a PR, and when the user asks whether a change is ready.
---

# Verify a change

Done means the gates ran after your last edit, you saw their output, and your report says what passed and what
failed. Passing tests are not enough on their own: a test can be loosened until it passes.

## Steps

1. Run `bash .claude/skills/verify/check.sh`. Pass a base branch as the first argument if the work does not start from
   `main`. The script runs typecheck, lint and tests, then lists test changes that need a closer look.
2. Read the whole diff: `git diff $(git merge-base HEAD main)`, plus every untracked file the script lists. Check that
   each change belongs to the task.
3. Check that no test was weakened to make it pass. Look at every line the script flags, and read
   [reference.md](reference.md) for what counts as weakening. A test changed because the behavior was meant to change
   is fine; give the reason in the report.
4. If a gate fails, fix it and run the script again. Report the final run.

## Report

End with this block. Do not round up: a skipped gate is not a pass.

```
Verification: PASS | FAIL
- typecheck: pass | fail
- lint: pass | fail
- tests: <N> passed, <M> skipped (say why they skipped and what that leaves unchecked)
- diff: <files changed>; <anything outside the task, or "nothing outside the task">
- tests changed: <"none weakened", or each change and its reason>
- not verified: <what the gates cannot cover: UI by eye, prompt quality, deploy>
```

When a gate fails, paste the failing lines of its output under the block.

## Rules

- Do not run `pnpm eval`: it calls Claude and costs money. If the change touches prompts, `apps/api/src/llm/` or eval
  cases, write under "not verified" that an eval run is needed, and ask the user before running one.
- Do not edit a test to make it pass unless the behavior was meant to change.
- DB tests skip when Postgres is down. If the change touches `apps/api/src/repo/`, `db/migrations/` or
  `scripts/migrate.ts`, start Postgres (`colima start`, then `pnpm db:up`) and run the script again.
