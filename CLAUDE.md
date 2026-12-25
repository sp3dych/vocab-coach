# CLAUDE.md

`vocab-coach`: the learner enters a word, the sentence it came from and optionally the book. Claude explains it as a
structured card that streams into the web app and is saved to a Postgres deck. It is the practice project for the
Anthropic "Building with the Claude API" course. `ROADMAP.md` has the plan, `LOG.md` the measured results.

## Claude API code is written by hand

The author writes all code that calls the Anthropic SDK or builds Claude requests: messages, streaming, tool use,
structured output, prompt caching, token and cost math. It lives in `apps/api/src/llm/` and
`apps/api/src/evals/grade.ts`; a hook blocks edits there.

For help in that area, give hints, link the relevant page on https://docs.claude.com, or review the author's code and
point out problems. Everything else is yours to write: config, UI, DB and migrations, tests, Docker, deploy scripts,
tooling.

## Commands

```sh
pnpm db:up            # Postgres (pgvector/pgvector:pg16) via Docker Compose
pnpm db:migrate       # apply db/migrations/*.sql, tracked in schema_migrations
pnpm dev              # api on :3001, web on :5173
pnpm typecheck        # tsc on every package
pnpm lint             # eslint + prettier --check
pnpm format           # prettier --write
pnpm test             # vitest; no API key needed, DB tests skip when Postgres is down
pnpm eval --help      # eval runner; it calls Claude and costs money, so ask before running it
pnpm eval:compare <baseline.json> <new.json>
```

## Layout

- `apps/api`: Hono on @hono/node-server, `pg`, dotenv. Routes in `src/routes/`, SQL in `src/repo/`, login and daily
  limit in `src/middleware/`, evals in `src/evals/` (cases in `cases.json`, results in `results/`).
- `apps/web`: React + Vite, plain CSS.
- `apps/mcp`: read-only MCP server (stdio) that reads the deck through the HTTP API, see `docs/mcp.md`. Stdout carries
  the protocol, so log with `console.error`.
- `packages/shared`: Zod schemas, shared types, and deck grouping and search (`src/deck.ts`), exported as TS source
  (no build step).
- `db/migrations`: numbered SQL files, applied by `scripts/migrate.ts`.
- `deploy/`: one AWS Lightsail server running Docker Compose (app, Postgres, Caddy).

## Conventions

- pnpm workspaces, ESM, TypeScript strict, Node 22 (`.nvmrc`).
- Request and response shapes are Zod schemas in `packages/shared`, used by both apps. Validate request bodies with
  `safeParse` and return 400 with the issues.
- One `.env` at the repo root, copied from `.env.example`. Only `VITE_*` variables reach the browser.
- Development uses the `vocab_coach_dev` database; `vocab_coach` is the real deck.
- To change the schema, add a new `db/migrations/NNN_name.sql`; applied migrations stay as they are.
- Plain CSS for styling, no UI libraries.
- Put tests next to the code as `*.test.ts`.

## Evals

- Tune prompts on the dev cases; report results on holdout.
- Keep eval cases out of prompts and field descriptions, or the model copies the answer.
- Compare a run with `apps/api/src/evals/results/baseline-holdout-sonnet.json`.
- A case failing 3/3 is a bug; one failing 1/3 needs more runs before anything changes.

## Learning log

After an experiment, add a dated entry to `LOG.md`: what changed, the numbers, what was learned.
