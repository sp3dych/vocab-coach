# Development

The short setup is in the [README](../README.md#run-it-locally).

## Scripts

| Script                   | What it does                              |
| ------------------------ | ----------------------------------------- |
| `pnpm dev`               | api + web in parallel                     |
| `pnpm db:up` / `db:down` | start / stop Postgres                     |
| `pnpm db:migrate`        | apply pending `db/migrations/*.sql`       |
| `pnpm typecheck`         | `tsc` across the repo                     |
| `pnpm lint` / `format`   | ESLint + Prettier check / write           |
| `pnpm test`              | Vitest                                    |
| `pnpm build`             | api bundle (tsup) + web build (vite)      |
| `pnpm eval`              | run the evals (calls Claude, costs money) |
| `pnpm eval:compare`      | compare two eval result files             |

## Dev vs real database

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
