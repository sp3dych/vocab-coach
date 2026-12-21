# Vocab Coach — Roadmap

Practice project for Anthropic Academy's *Building with the Claude API* course, and the capstone for interview prep.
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
| Version | Cost per word | Construction caught | Length rule followed |
|---|---|---|---|
| No system prompt | ~$0.006 | n/a (essay) | n/a |
| v1 (max 3 sentences) | ~$0.0024 | 2/3 | 0/3 |
| v2 (max 5 sentences) | ~$0.0024 | 3/3 | 0/3 |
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
**Open:** 💡 measure tool loop vs prefetch · trim the tool result (deduplicate, drop timestamps) · decide what a
repeated word should do (skip, or group in the deck).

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

### 🔜 M7. Prompt caching
**Course section:** Prompt caching
**Build:** mark the stable prefix (tools, system prompt, schema) with `cache_control`. Check the minimum cacheable
length for the model, and add few-shot examples if the prefix is too short. Read `cache_creation_input_tokens` /
`cache_read_input_tokens`.
**Done when:** cost per word before and after caching is measured and logged.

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

| Phase | Build | Shows |
|---|---|---|
| ⏳ Telegram bot | Send a word and sentence while reading; get the card back and save it | The API is client-agnostic |
| ⏳ MCP server | Expose the deck to Claude Desktop / Claude Code: "quiz me on this week's words" | Tools, agents, MCP |
| ⏳ RAG | Import Kindle `My Clippings.txt`, store embeddings in pgvector, answer "where else did I see this word?" with citations | Retrieval, chunking, citations |
| ✅ Deploy | Password login, daily limit, one AWS Lightsail server (Docker Compose: app, Postgres, Caddy), daily snapshots | Shipping a real app |
| ⏳ Production | Evals in CI, prompt-injection handling, a tested restore from backup, alerts when the app is down | Production quality |
| 💡 Mobile | Expo app reusing the shared TS types (a PWA covers phones until then) | Mobile |

---

## Backlog / ideas
- Deck UI: group by word (e.g. "incredible ×7"), expand a row into the full card, search.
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
