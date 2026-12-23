# What counts as a weakened test

A test is weakened when a change makes it pass without the code getting better. `check.sh` flags the lines below; it
cannot judge them. Read each one and decide whether the behavior was meant to change.

## Tests that stop running

- `it.skip`, `describe.skip`, `it.todo`, `xit`, `xdescribe`: the test no longer runs.
- `it.only` or `describe.only`: every other test in the file stops running.
- `skipIf` / `runIf` with a new or wider condition.
- A deleted test, a deleted case from an `it.each` table, or a deleted test file.
- A change to `include` or `exclude` in `vitest.config.ts` that drops files.

## Assertions that check less

- A precise matcher swapped for a loose one: `toEqual(x)` to `toBeDefined()`, `toBe(3)` to `toBeGreaterThan(0)`,
  `toThrow('message')` to `toThrow()`, `toEqual` to `toMatchObject`.
- An expected value edited to match what the code now returns, when nothing says the behavior should change.
- A deleted `expect(...)` line, or a call wrapped in `try/catch` that swallows the failure.
- `expect.anything()`, `expect.any(Object)` or a regex replacing a literal value.
- A longer timeout or retry count that hides a slow or flaky test.

## Checks silenced elsewhere

- `// eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `as any` or `as unknown as` added to make a gate pass.
- Edits to `apps/api/src/evals/cases.json` or files in `apps/api/src/evals/results/`, including the holdout
  baseline: changing a case or a baseline changes what an eval measures.

## Fine

- New tests and new cases.
- A test changed together with an intended behavior change, when the report gives the reason.
- Renames and moves that keep the assertions.
