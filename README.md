# Vocab Coach

Enter a word, the sentence it came from and optionally the book, and get an explanation from Claude.
Words are saved to a deck in Postgres.

A practice project for the Anthropic "Building with the Claude API" course. The Claude API code is
written by hand. See `CLAUDE.md` and the `TODO(you)` comments.

## Stack

pnpm workspaces · Node 22 · TypeScript (strict, ESM) · Hono API · React + Vite web ·
Zod schemas shared between both · Postgres 16 + pgvector · Vitest · ESLint + Prettier

```
apps/api         Hono API (health, words, explain stub)
apps/web         React UI
packages/shared  Zod schemas + shared types
db/migrations    SQL migrations
scripts          migrate.ts
```

## Setup

Prerequisites: Node 22+, pnpm, and a Docker runtime.

```sh
cp .env.example .env      # then fill in ANTHROPIC_API_KEY
pnpm install
pnpm db:up                # Postgres on localhost:5432
pnpm db:migrate
pnpm dev                  # api http://localhost:3001 · web http://localhost:5173
```

Check it: `curl localhost:3001/api/health` should return `{"status":"ok","db":"connected"}`.

### Dev vs real database

Postgres holds two databases, both created by `pnpm db:migrate`:

| Database          | Used for                   | Selected by                                 |
| ----------------- | -------------------------- | ------------------------------------------- |
| `vocab_coach_dev` | experiments, test runs     | `DATABASE_URL` in `.env` (the default)      |
| `vocab_coach`     | your real deck, kept clean | `DATABASE_URL` set in the shell (see below) |

A `DATABASE_URL` set in the shell overrides `.env`, so to use or migrate the real deck:

```sh
export REAL_DB=postgres://vocab:vocab@localhost:5432/vocab_coach
DATABASE_URL=$REAL_DB pnpm db:migrate
DATABASE_URL=$REAL_DB pnpm dev
```

Run `pnpm db:migrate` for both databases after adding a migration.

## Deploy (Render + Neon)

One Docker image serves both the API and the web app. It applies new migrations when it starts.

1. **Neon:** create a project in AWS US East 2 (Ohio), the same region as in `render.yaml`, and copy its
   connection string (direct, not pooled).
2. **Claude Console:** create a separate API key for the deployed app and set a monthly spend limit.
3. **Render:** New → Blueprint, choose this repo and the branch. Render reads `render.yaml` and asks for:

   | Variable            | Value                                                    |
   | ------------------- | -------------------------------------------------------- |
   | `DATABASE_URL`      | the Neon connection string                               |
   | `ANTHROPIC_API_KEY` | the new key                                              |
   | `APP_PASSWORD`      | at least 16 characters, e.g. from `openssl rand -hex 16` |

4. Open the Render URL and log in.

`EXPLAIN_DAILY_LIMIT` (default 50) caps explanations in any 24 hours. Changing `APP_PASSWORD` logs
every device out.

To copy the local deck, do it after the first deploy (so the tables exist) and before adding words there:

```sh
# use vocab_coach_dev instead of vocab_coach if your words are in the dev database
docker exec vocab-coach-db-1 pg_dump -U vocab -d vocab_coach --data-only --table=words \
  | docker exec -i vocab-coach-db-1 psql "<Neon connection string>"
```

## Docker runtime: why Colima

This project uses [Colima](https://github.com/abiosoft/colima) as the Docker runtime:

- **All command-line.** No GUI app to open and no license screen to click through, so setup can
  be scripted and verified end to end.
- **Free with no conditions.** MIT-licensed. Docker Desktop needs a paid plan at companies with
  more than 250 people or $10M revenue, and OrbStack is paid for commercial use.
- **Light.** One small Lima VM, no background app.

The trade-offs: OrbStack is faster and more polished on macOS, and Docker Desktop has the most docs
and a GUI. `docker-compose.yml` is identical for all three, so switching later is free.

Install, either way:

- **Homebrew:** `brew install colima docker docker-compose`. Then register the Compose plugin in
  `~/.docker/config.json` with `"cliPluginsExtraDirs": ["/opt/homebrew/lib/docker/cli-plugins"]`.
- **Without Homebrew:** put the official release binaries for `colima`, Lima (`limactl` plus its
  `share/`) and the `docker` CLI in `~/.local`, and `docker-compose` in `~/.docker/cli-plugins/`.
  No sudo needed.

Then `colima start`. Run it again after a reboot, before `pnpm db:up`.

## Scripts

| Script                   | What it does                         |
| ------------------------ | ------------------------------------ |
| `pnpm dev`               | api + web in parallel                |
| `pnpm db:up` / `db:down` | start / stop Postgres                |
| `pnpm db:migrate`        | apply pending `db/migrations/*.sql`  |
| `pnpm typecheck`         | `tsc` across the repo                |
| `pnpm lint` / `format`   | ESLint + Prettier check / write      |
| `pnpm test`              | Vitest                               |
| `pnpm build`             | api bundle (tsup) + web build (vite) |
