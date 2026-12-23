# Vocab Coach — Roadmap

Practice project for Anthropic Academy's _Building with the Claude API_ course, and the capstone for interview prep.
A learner pastes a word and the sentence it came from (usually a Kindle book) and gets a structured, streamed
explanation card that is saved to their deck.

**Stack:** pnpm monorepo · TypeScript · Hono API · React + Vite · Postgres + pgvector · Zod (shared schemas) · Claude API (`@anthropic-ai/sdk`)

**Ground rules**

- Claude API code (requests, streaming, tools, structured output, caching, cost) is written by hand, as practice.
  Claude Code only writes boilerplate (config, UI, DB, Docker, tests).
- One commit per milestone. One line in `LOG.md` per experiment: what changed, the numbers, what was learned.
- Change one thing at a time and measure it (tokens, cost, latency, quality).

**Status key:** ✅ done · 🔜 next · ⏳ planned · 💡 optional

---

## Part 1: Course milestones

### ✅ M0. First request

**Course section:** Accessing the API
**Built:** `explainWord(word, sentence)` in `apps/api/src/llm/explain.ts` and a CLI script that prints the full response.
**Learned:**

- A response's `content` is an array of blocks (text, tool_use, thinking), not a string.
- `stop_reason` says why Claude stopped. `max_tokens` means the answer was cut off; the API does not raise an error.
- `max_tokens` caps output only. You pay for tokens actually generated, not for the cap.
- There are only two roles, `user` and `assistant`. The system prompt is a separate top-level parameter.

**Done when:** the CLI prints a real explanation, plus `usage` and its cost.

### ✅ M1. System prompt

**Course section:** System prompts, temperature
**Built:** `SYSTEM_PROMPT_V1`/`V2` (role, learner level, length, what to cover). The user message carries data only,
in `<word>` / `<sentence>` tags.
**Results:**

| Version              | Cost per word | Construction caught | Length rule followed |
| -------------------- | ------------- | ------------------- | -------------------- |
| No system prompt     | ~$0.006       | n/a (essay)         | n/a                  |
| v1 (max 3 sentences) | ~$0.0024      | 2/3                 | 0/3                  |
| v2 (max 5 sentences) | ~$0.0024      | 3/3                 | 0/3                  |

**Learned:**

- The system prompt holds stable, trusted instructions; messages hold per-request, untrusted data.
  This helps resist prompt injection, keeps multi-turn conversations consistent, and makes the prompt cacheable.
- Content rules work. Numeric length limits ("max N sentences") are weak; structure controls length better.
- Rules that compete with each other get broken unpredictably, so give them an order of priority.

### ✅ M2. Structured output

**Course section:** Structured data
**Built:** `ExplanationSchema` (Zod) in `packages/shared`, requested with native structured outputs:
`output_config.format` + `zodOutputFormat()`.
**Card fields:** meaning · construction (nullable) · commonUsage · memoryTip · example · formality · level · seenBefore
**Results:** text → structured output: 205/217 tokens ($0.00258) → 852/261 tokens ($0.00431).
The schema adds **~647 input tokens per request**, a fixed overhead and a candidate for caching.
**Learned:**

- Use structured output wherever code consumes the result; use plain text where a human only reads it.
- Field descriptions are prompts. A vague description ("how formal this usage is") gives inconsistent answers.
- Still validate with Zod and still check `stop_reason`: truncated JSON cannot be parsed.

### ✅ M3. Streaming

**Course section:** Response streaming
**Built:**

- `streamExplanation()` with `onPartial` (partial JSON parsing via `partial-json`), a 50 ms throttle,
  de-duplication, and an `AbortSignal`.
- `POST /api/explain` as an SSE endpoint (Hono `streamSSE`) with `partial`, `tool`, `done` and `error` events.
- `insertWord()` with parameterized SQL, saving only after Zod validation.
- The web UI renders the card as it streams and refreshes the deck on `done`.

**Results:** first partial **930 ms** vs complete **2,652 ms**. Throttling cut SSE events per card from ~49 to ~10.
Schema v3 fixes: `formality` neutral → literary, and `example` now uses the target word (3/3), with no leakage
("Tired as he was" → literary; "took after" → neutral).
**Learned:**

- Partials are untrusted previews (e.g. `"formality":"neut"`). Only the validated final card is saved.
- `jsonb` doesn't preserve key order. `pg` returns `numeric` columns as strings.
- When a prompt change "does nothing", check `input_tokens` first: unchanged means the change never reached the model.
- Avoid data leakage: examples written into the prompt must not also be eval cases.
- Have code check whatever code can check (`checkCard`); leave judgement calls to the model.

### ✅ M4. Tool use (agent loop)

**Course section:** Tool use
**Built:** a `lookup_word` tool (reads the deck); an agent loop with `MAX_TURNS`, `tool_result` / `is_error` handling,
and an SSE `tool` event ("Checking your deck…"). Saving stays in code, not in a tool.
**Results:** 3,388 in / 414 out = **$0.0109**, versus $0.0044 without the tool (2.5×). Every turn resends the whole
history, plus the tool result.
**Learned:**

- Give the model read tools freely; keep writes deterministic or behind user approval.
- Tool descriptions are prompts.
- For a lookup that always runs, prefetching in code is likely cheaper and faster. Tools pay off when the model
  decides whether and what to look up.

**Follow-up (done):** replaced the tool with a deck lookup in code before the Claude call; earlier sentences go in
the user message. One request instead of two: "reluctant" $0.0102 / 4.0 s → **$0.0048 / 3.1 s**, "brittle"
$0.0099 / 3.7 s → $0.0051 / 2.9 s.
**Open:** 💡 decide what a repeated word should do in the deck (grouping is planned in Part 3, days 3–4).

### ✅ M5. Usage & cost tracking

**Course section:** Usage, pricing
**Built:** `costUsd()` from `usage`; tokens and cost stored per card and shown in the UI; summed across agent turns.
**Learned:** output tokens cost 5× as much as input on Sonnet 5.5 ($2 / $10 per million tokens), so controlling
output length is the biggest cost lever.

### ✅ M6. Evals

**Course section:** Prompt evaluation
**Built:** 43 cases (8 dev, 35 holdout) in `apps/api/src/evals/cases.json`; code checks; a pinned Opus 5.5 grader
(reasoning first, then accuracy, clarity and constructionQuality, each 1–5); `pnpm eval` and `pnpm eval:compare`.
**Results:** Sonnet 5.5 vs Haiku 5.5 on holdout: accuracy 4.66 vs 4.60 (a tie), clarity **4.60 vs 4.33**, cost per card
$0.0049 vs $0.00025. Kept Sonnet.
**Learned:**

- Tune on dev, report on holdout, and never put an eval case in the prompt.
- Code checks whatever code can check; the model grader finds the rest. Turn its findings into code checks.
- Calibrate the grader against human scores and deliberately broken cards before trusting it.

### ✅ M7. Prompt caching (evals only)

**Course section:** Prompt caching
**Built:** a cache breakpoint on the card and grader system prompts in the eval runner; cost and token totals include
`cache_creation_input_tokens` / `cache_read_input_tokens`. One request runs before the parallel ones to warm the cache.
**Results:** dev set, 8 cases × 3 runs, same requests priced with and without caching:

|           | No cache | Cached  | Saved |
| --------- | -------- | ------- | ----- |
| 24 cards  | $0.1172  | $0.0600 | 49%   |
| Grading   | $0.3077  | $0.1731 | 44%   |
| Whole run | $0.4249  | $0.2331 | 45%   |

**Learned:**

- Caching doesn't reduce tokens; it makes repeated input cheaper (Sonnet: 0.05× to read, 1.25× to write).
- A breakpoint on the system prompt also caches the output schema: 1,255 tokens instead of about 160.
- `input_tokens` leaves out cached tokens, so cost and token totals must add the cache fields.
- Parallel requests sent before the cache is written all miss it.
- The app doesn't cache: a single lookup pays 1.25× for a cache nobody reads. It would pay off only if more than
  about 21% of lookups came within 5 minutes of the previous one.

### 💡 M8. Extended thinking, citations, PDF

**Course section:** Features of Claude
**Build (optional):** compare extended thinking on hard idioms (quality vs `thinking_tokens` cost). Citations and
PDF support come back with Kindle import in Part 2.

---

## Part 2: Capstone phases (one new client per phase)

```
Postgres + pgvector ── API (Node/TS) ──┬── Web app (React)        ✅
                                       ├── Telegram bot           ⏳
                                       ├── MCP server             ⏳
                                       └── iOS + Android (Expo)   💡
```

**Architecture rules:** only the API touches the DB · the Claude call lives in the API (no client holds the key) ·
shared Zod types and schemas in `packages/shared`.

| Phase           | Build                                                                                                                   | Shows                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| ⏳ Telegram bot | Send a word and sentence while reading; get the card back and save it                                                   | The API is client-agnostic     |
| ⏳ MCP server   | Expose the deck to Claude Desktop / Claude Code: "quiz me on this week's words"                                         | Tools, agents, MCP             |
| ⏳ RAG          | Import Kindle `My Clippings.txt`, store embeddings in pgvector, answer "where else did I see this word?" with citations | Retrieval, chunking, citations |
| ✅ Deploy       | Password login, daily limit, one AWS Lightsail server (Docker Compose: app, Postgres, Caddy), daily snapshots           | Shipping a real app            |
| ⏳ Production   | Evals in CI, prompt-injection handling, a tested restore from backup, alerts when the app is down                       | Production quality             |
| 💡 Mobile       | Expo app reusing the shared TS types (a PWA covers phones until then)                                                   | Mobile                         |

---

## Part 3: Claude Code in Action, applied to this repo

Course: https://academy.claude.com/courses/claude-code-in-action (9 lessons). About 8 days, 14 exercises. Every
feature the course teaches is used at least once on this repo, and each exercise ends in something committed (under
`.claude/`, `.github/` or `scripts/`), so the setup is visible on GitHub.

| Lesson                             | Feature                                                                                         | Exercise  |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- | --------- |
| 1. Steering long sessions          | plan mode, `/compact <focus>`, rewind menu, `/goal`, loop, worktrees + `.worktreeinclude`       | 6, 7, 12  |
| 2. A CLAUDE.md that Claude follows | lean `CLAUDE.md`                                                                                | 1         |
| 3. Verification skills             | `.claude/skills/<name>/SKILL.md` + side files and scripts                                       | 4         |
| 4. Permission modes                | manual, accept edits, plan, auto, don't ask, bypass; permission rules                           | 2         |
| 5. Hooks                           | Stop, PostToolUse, PreToolUse hooks                                                             | 3         |
| 6. Scheduled tasks and headless    | `/schedule`, `claude -p`, `--output-format json --json-schema`, `--resume`, `--bare`, Agent SDK | 9, 10, 11 |
| 7. GitHub Actions and Code Review  | Claude GitHub Action, managed Code Review                                                       | 10        |
| 8. Verifying unsupervised runs     | auto mode, `/code-review`, `git diff <start>`, a cold second opinion                            | 8         |
| 9. Plugins                         | package the setup as a plugin                                                                   | 13        |
| Quiz                               |                                                                                                 | 14        |

### 🔜 Day 1. Configure Claude (lessons 2, 4, 5)

1. **Lean `CLAUDE.md`** (about 60 lines): purpose, the hand-written-code rule, commands, layout, conventions.
   Move anything Claude must never skip into hooks (exercise 3) and repeated procedures into skills (exercise 4).
2. **Permissions** in `.claude/settings.json`: `pnpm test`, `typecheck` and `lint` are allowed; reading `.env` is
   denied. Then try every mode on a small task and note in `LOG.md` when each fits:
   - Shift+Tab cycles manual → accept edits → plan → auto; the status bar shows the current mode.
   - `claude --permission-mode dontAsk` (only pre-approved tools run, everything else is refused).
   - Bypass permissions: read about it only; it belongs in an isolated container or VM, not on this laptop.
   - Check that the deny rule on `.env` still holds in auto mode.
3. **Hooks:**
   - **Stop:** runs `pnpm test` and blocks the end of the turn on failure with a JSON `decision: "block"`, then
     exits 0 (the course warns that `exit 2` can let Claude stop when a test reports a missing file);
   - **PostToolUse** on Edit/Write: lint and typecheck the changed package after each edit, and feed errors back;
   - **PreToolUse:** blocks edits to `apps/api/src/llm/**`, so the "write Claude API code by hand" rule is enforced
     in code, not just asked for in a prompt.

**Done when:** a change that breaks a test can't end the turn, a type error is reported right after the edit, and
an edit to `llm/` is refused.

### ⏳ Day 2. Skills and subagents (lesson 3)

4. **Verification skills** in `.claude/skills/`, each a `SKILL.md` (name, trigger description, procedure) with side
   files:
   - `/verify`: typecheck, lint and tests via a `check.sh` script, which also flags weakened tests in the diff. No
     `curl` against `/api/explain`: it calls Claude, so every check would cost money and need `pnpm dev` running;
   - `/eval`: run evals and compare with `results/baseline-holdout-sonnet.json`; a `reference.md` explains the result
     format and what counts as a real difference (3/3 failures vs 1/3);
   - `/new-case`: add an eval case to dev or holdout, never one that appears in a prompt;
   - `/log`: add a dated entry to `LOG.md`.
5. **Subagents:** `code-reviewer` (checks a diff against `CLAUDE.md`, the cold second opinion from lesson 8) and
   `eval-analyst` (reads an eval run and explains what changed against the baseline).

### ⏳ Days 3–4. Steering a long session: deck UI v2 (lesson 1)

6. **Deck UI v2:** group cards by dictionary form ("incredible ×7"), expand a row into the full card, search.
   - Work in a worktree: `claude --worktree deck-ui-v2`, with a `.worktreeinclude` that copies `.env`.
   - Start in plan mode and edit the plan before any code is written.
   - `/compact` with a focus, e.g. `/compact Focus on the grouping query and the API shape`.
   - Rewind (Esc Esc on an empty prompt): try "Restore code", "Restore conversation" and "Summarize from here" once
     each, after a deliberate wrong turn.
7. **`/goal`** for the last stretch, with a condition Claude's output can prove, e.g.
   `/goal pnpm typecheck reports zero errors and pnpm test passes, including a test for grouping by dictionary form`.
   Cancel with `/goal clear`.

### ⏳ Day 5. Unsupervised run: MCP server (lesson 8)

8. Claude scaffolds the MCP server in its own worktree, in **auto mode** (not bypass) with a `/goal`, while you're
   away. The Stop and PostToolUse hooks keep it honest. When you're back, verify it:
   - `/code-review` on the changes;
   - `git diff <commit it started from>` and `git status` (plain `git diff` misses new files and commits);
   - the `code-reviewer` subagent, or a fresh session, for a cold second opinion;
   - a manual test from Claude Desktop or Claude Code ("quiz me on this week's words").

   This also starts the MCP server phase in Part 2.

### ⏳ Days 6–7. Automate repeat work (lessons 6, 7, 1)

9. **Headless eval reports:** `claude -p` with `--output-format json --json-schema` turns an eval run into a report
   with a fixed shape (verdict, regressions, cases to rerun), read with `jq`. Also:
   - `--resume <session_id>` to ask a follow-up question about the same report;
   - `--bare` once, to see what it skips (hooks, skills, CLAUDE.md) and that it needs `ANTHROPIC_API_KEY`;
   - 💡 the same report as an Agent SDK `query()` script with `allowedTools` and a permission mode, written by hand.
10. **GitHub Actions CI:** typecheck, lint and tests on every PR; the Claude GitHub Action for PR review and
    `@claude` mentions; evals when `apps/api/src/llm/prompts.ts` or the schema changes. 💡 Managed Code Review
    needs the Owner role on a Team or Enterprise plan; use it if available.
11. **Weekly eval run** as a cloud scheduled task (`/schedule`, or claude.ai/code/routines), to catch model drift
    against the baseline. It runs from a fresh clone and pushes to a `claude/` branch; it needs a paid plan and
    `ANTHROPIC_API_KEY` in its environment. Fallback: a GitHub Actions cron.
12. **Loop:** a self-paced loop that watches the CI run on an open PR and fixes failures until it is green.

### ⏳ Day 8. Share it (lesson 9)

13. **Plugin:** package the skills, subagents and hooks as one plugin, and install it in a fresh clone to test it.
14. **Course quiz** and the badge; add a `LOG.md` entry with what each feature was worth on this repo.

---

## Backlog / ideas

- Separate dev database for experiments; clean test rows out of the real deck.
- `example` variety (avoid repeated "marathon" examples).
- Consistent `construction` when the learner selects a whole phrase ("took after" gets one, "put up with"
  gets null). Add "null when the target itself is the whole phrase" to the field description, set those
  eval cases to `"construction": "null"`, and measure it like construction-v2. Watch `inversion-little-did`.
- Eval findings (add new dev cases for these; don't tune on the holdout ones):
  - Sonnet fills `construction` with ordinary grammar ("be salty about something", "albeit + noun phrase").
  - A word used twice ("bear … bear"): both models explain one and don't clearly mention the other.
  - A phrase that isn't in the sentence ("get diluted"): the card should say so.
  - `level` sometimes rates the construction instead of the word ("tired" got A2, B1 and B2).
  - Some checks are too strict: "figured the problem out" should count as "figure out".
- `checkCard`: handle inflections and phrasal verb forms ("take after" vs "took after").
- Learner profile (level, native language) stored per user and used to build the system prompt.
- Store `prompt_version` per card.
- Anki export.

## Interview talking points (from measured results)

- "A system prompt cut cost per word by ~60%. Numeric length limits were ignored 0/6 times, so structure controls length."
- "Structured output added a fixed ~650 input tokens per request; that's the caching target."
- "Streaming: first content in 930 ms vs 2.65 s for the full card. A 50 ms throttle cut SSE events by 80%."
- "Partials are display-only; only the Zod-validated card is saved. We check `stop_reason` on every response."
- "The tool loop cost 2.5× a single call because the history is resent every turn. For a lookup that always runs, prefetch in code."
- "Field descriptions are prompts: one rewording fixed formality (neutral → literary) without leaking the test case."
- "Replacing the tool loop with a lookup in code halved cost per card ($0.0102 → $0.0048) and saved about 0.9 s."
- "Haiku tied Sonnet on accuracy at 1/20 the price but lost on clarity (4.33 vs 4.60), so I kept Sonnet."
- "Prompt caching cut the eval run's cost by 45%. The app doesn't cache, because single lookups would pay the write premium for nothing."
- "Hooks enforce rules that prompts only suggest: edits to the hand-written `llm/` folder are blocked in code."
