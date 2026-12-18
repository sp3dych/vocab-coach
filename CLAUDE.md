# CLAUDE.md

## Purpose

`vocab-coach` is a practice project for the Anthropic **"Building with the Claude API"** course.
You enter a word, the sentence it appeared in and optionally the book, and Claude explains it.
Explained words are saved to a deck in Postgres.

## The rule (read this first)

**Never write or complete code that calls the Anthropic SDK or builds Claude requests.** That covers
messages, streaming, tool use, structured output, prompt caching and token/cost calculation.
The author is writing that code by hand to learn it.

If asked for help in that area:

- give hints and explain concepts,
- point to the relevant page on https://docs.claude.com,
- or review the author's code and point out problems.

Do **not** write the code itself, not even "just a snippet". That code lives in `apps/api/src/llm/`
and in the `TODO(you)` stubs (`apps/api/src/routes/explain.ts`, `apps/web/src/api.ts`,
`packages/shared/src/index.ts`).

Boilerplate is fine to write: config, UI, DB/migrations, tests, Docker, tooling.

## Commands

```sh
pnpm install          # install deps
pnpm db:up            # start Postgres (pgvector/pgvector:pg16) via docker compose
pnpm db:migrate       # apply db/migrations/*.sql (tracked in schema_migrations)
pnpm dev              # api on :3001 + web on :5173
pnpm typecheck        # tsc on every package
pnpm lint             # eslint + prettier --check
pnpm format           # prettier --write
pnpm test             # vitest
pnpm build            # build api (tsup) and web (vite)
```

## Layout

- `apps/api`: Hono on @hono/node-server, `pg`, dotenv. Routes are in `src/routes/`.
- `apps/web`: React + Vite, plain CSS (no UI library).
- `packages/shared`: Zod schemas and shared types. It exports TS source directly (no build step).
- `db/migrations`: numbered SQL files, applied by `scripts/migrate.ts`.

## Conventions

- pnpm workspaces, Node 22 (`.nvmrc`), ESM everywhere, TypeScript strict.
- Request/response shapes are Zod schemas in `packages/shared`, used by both apps.
- Validate request bodies with the shared schema (`safeParse`) and return 400 with issues.
- One `.env` at the repo root (copy `.env.example`). Only `VITE_*` vars reach the browser.
- Migrations are append-only: add `NNN_name.sql` and never edit one that's already applied.
- Plain CSS, no UI libraries. Prettier formats, ESLint finds bugs.
- Keep `LOG.md` as a dated learning log.
