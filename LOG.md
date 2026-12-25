# Log

## 2026-12-18

| Run    | Cost      | Sentences | Caught "Incredible as it may seem"? |
| ------ | --------- | --------- | ----------------------------------- |
| 1 (v1) | $0.002450 | 5         | Yes                                 |
| 2      |           |           |                                     |
| 3      |           |           |                                     |

### Run 1 (v1)

```sh
pnpm tsx scripts/explain-cli.ts incredible "Incredible as it may seem, she has no formal art training."
```

> **Incredible** here means "hard to believe" (literally _not credible_). The structure "Incredible as it may seem, ..." means "Although it's hard to believe, ...", and it introduces a surprising fact.
>
> This is a fairly formal, fixed pattern (adjective + _as it may seem_), but the word is much more common in everyday English to mean "amazing" or "wonderful," like _an incredible view_ or _an incredible meal_.
>
> **Memory tip:** Think _in-credible_ = "can't be believed." Try the pattern with other words too: _Strange as it may seem..._, _Surprising as it may sound..._

Cost: $0.002450

### Milestone 1: summary

| Prompt                | Cost per call | Caught the construction | Stayed within length |
| --------------------- | ------------- | ----------------------- | -------------------- |
| Baseline (no system)  | ~$0.006       | n/a                     | n/a (essay-length)   |
| v1 (3-sentence limit) | $0.0024       | 2/3                     | 0/3 (4-5 sentences)  |
| v2 (5-sentence limit) | $0.0024       | 3/3                     | 0/3 (6-7 sentences)  |

Takeaways:

- The system prompt cut cost by about 60% compared with the baseline.
- Content rules work. Numeric length limits don't: both versions ran 1-2 sentences over.
- Keeping v2.

## 2026-12-19

### Milestone 3: done

- The web UI shows the explanation card as it streams in.
- Each explained word is saved to the deck with its token counts and cost.

Problem: explaining the same word twice saves a duplicate row in the deck.

Next (M4): give Claude a `lookup_word` tool so it can check the deck before explaining a word again.

### Milestone 4: done

Milestone 4: agent loop works (lookup_word → tool_result → card with seenBefore).
Cost 3388 in / 414 out = $0.0109 vs $0.0044 (2.5×): history resent each turn + bulky tool result.
Next: trim tool result, then compare tool vs prefetch.

## 2026-12-21

### Milestone 6: done

43 cases (8 dev, 35 holdout), code checks, and an Opus 5.5 grader. The prompt was tuned on dev only.

What the evals found in the prompt:

| Problem                                  | Found by                  | Before → after |
| ---------------------------------------- | ------------------------- | -------------- |
| `construction` included neighbour idioms | model grader              | 0/3 → 3/3      |
| "gonna" sometimes became "going to"      | reading the cards         | 2/3 → 10/10    |
| Formal pattern labelled "neutral"        | removing a leaked example | 5/6 → 20/20    |

Sonnet 5.5 vs Haiku 5.5 on holdout (35 cases × 3 runs, same prompt and rubric, $3.49 in total):

|                      | Sonnet  | Haiku    | Difference, 95% range |
| -------------------- | ------- | -------- | --------------------- |
| All code checks pass | 91%     | 95%      | not meaningful        |
| Accuracy             | 4.66    | 4.60     | -0.06 ± 0.16          |
| Clarity              | 4.60    | 4.33     | -0.27 ± 0.13          |
| Construction         | 4.78    | 4.92     | +0.14 ± 0.23          |
| Cost per card        | $0.0049 | $0.00025 | 20× cheaper           |

Decision: keep Sonnet. Haiku is about as accurate but less clear, mostly because of weaker memory tips.
For one user the price difference is small.

Takeaways:

- An example phrase in a field description must not be an eval case: the model copies the answer.
- The grader finds problems nobody wrote a check for. Turn each one into a code check.
- Check the grader too: against human scores, and with deliberately broken cards.
- One case failing 3/3 is a bug. One failing 1/3 needs more runs before changing anything.

Baseline: `apps/api/src/evals/results/baseline-holdout-sonnet.json`

### One request per card (replaces the `lookup_word` tool)

The deck lookup now runs in code before the Claude call, and earlier sentences go in the user message.

| Word                    | Tool loop (2 requests) | Lookup in code (1 request) |
| ----------------------- | ---------------------- | -------------------------- |
| "reluctant" (new)       | $0.0102, 4.0 s         | $0.0048, 3.1 s             |
| "brittle" (seen before) | $0.0099, 3.7 s         | $0.0051, 2.9 s             |

### Milestone 7: prompt caching (evals only)

Dev set, 8 cases × 3 runs, same requests priced with and without caching:

|           | No cache | Cached  | Saved |
| --------- | -------- | ------- | ----- |
| 24 cards  | $0.1172  | $0.0600 | 49%   |
| Grading   | $0.3077  | $0.1731 | 44%   |
| Whole run | $0.4249  | $0.2331 | 45%   |

The card prompt was still cached from a test minutes earlier; a cold start adds about $0.003.

Takeaways:

- Caching doesn't reduce tokens, it makes repeated input cheaper (Sonnet: 0.05× to read, 1.25× to write).
- A breakpoint on the system prompt also caches the output schema: 1,255 tokens instead of about 160.
- `input_tokens` leaves out cached tokens, so cost and token totals must add the cache fields.
- Run one request before the parallel ones, or they all miss the cache.
- The app doesn't cache: a single lookup would pay 1.25× for a cache nobody reads. It would pay off
  only if more than about 21% of lookups came within 5 minutes of the previous one.

### Deployed: the app is online

One AWS Lightsail server in Montreal ($7 a month plus snapshots) runs the app, Postgres and Caddy (HTTPS).
The first live card cost $0.0049.

- **Login:** one password for the whole app, in a signed cookie that lasts 90 days.
- **Spend protection:** 50 explanations in any 24 hours, counted in Postgres so a restart doesn't reset it.
- **Backups:** daily server snapshots.
- **Updates:** `deploy/deploy.sh` builds the last commit on the server. Steps are in the README.

Why Lightsail: always on, a Canadian region, and a fixed price. Render + Neon would have been free, but the app
sleeps after 15 minutes and neither has a Canadian region.

Takeaways:

- A public app that calls a paid API needs a login and a limit before it goes online, not after.
- Serving the web app from the API means one URL, no CORS, and a simple login cookie.
- Rehearse the production setup locally first. It worked there, so the only surprise on AWS was a naming rule.

## 2026-12-23

### Claude Code in Action: hooks, a verify skill and CI

Lessons 3–7 of the course, practised on this repo (roadmap exercises 2–4 and 10).

- **`protect-main` hook:** blocks Claude's pushes to `main`. A `claude -p` review of the diff found two bypasses
  (`git checkout main && git push`, `bash -c "git push origin main"`); both were real and are fixed, with 50+ tests.
- **`verify` skill:** `check.sh` runs typecheck, lint and tests, then flags weakened tests. With a planted bug and its
  test marked `it.skip`, the tests "passed" (159 passed, 1 skipped) and the script flagged the `it.skip` line.
- **CI:** `ci.yml` runs `check.sh` with Postgres on every PR in about a minute. Its first skip check passed without
  checking anything: the printed test count never reached the log in CI. It now reads vitest's JSON report and
  fails without one: 197 in total, 0 skipped.
- **Claude GitHub Action:** the first review was skipped. The app only runs a `claude.yml` that is already on the
  default branch, and the skipped job still showed a green check.

Takeaways:

- `CLAUDE.md` asks, a skill guides, a hook enforces. Only a server-side rule (branch protection) also covers my own
  terminal.
- A green check means the job didn't fail, not that it did its work. Check for the output itself: the test count,
  the review comment.
- A cheap `claude -p` pass over a diff is worth it: it found holes in a hook that had already been tested.
- Stacked PRs only retarget to `main` when the merged base branch is deleted. Without that, merges land in the
  stacked bases and `main` doesn't get them.

## 2026-12-25

### MCP server: the deck in Claude Code

`apps/mcp` is a read-only stdio server with two tools (`search_deck`, `get_card`) and a `quiz` prompt. "Quiz me on this
week's words" works in Claude Code against the deployed app, which had 13 words from the last 7 days. The API didn't
change.

Takeaways:

- The MCP server is one more client of the HTTP API. It reuses the login, and deck grouping and search moved to
  `packages/shared` so the web app and the server share them.
- Over stdio, stdout carries the protocol, so logs go to stderr.
- A tool's error message is read by the model and the user, so it should say what to fix. With the wrong variable name
  in `.env`, "Could not reach the Vocab Coach API at http://localhost:3001" showed that the address wasn't being read.
- The Claude review on the PR found that the API's answer was used without checking it. It is now validated with Zod,
  so a wrong address gives a clear message.
