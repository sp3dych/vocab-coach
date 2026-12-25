# Vocab Coach

**Paste a word and the sentence you found it in. Claude explains what it means _there_, on a card that streams in and is saved to your deck.**

A dictionary tells you what "incredible" means, but not what "Incredible as it may seem, …" is doing in the sentence you just read.

<p align="center">
  <img src="docs/screenshot.png" width="640" alt="The Vocab Coach deck with the card for “incredible” open: its meaning in the sentence, the “Incredible as it may seem” construction, common usage, an example, a memory tip, and the tokens and cost of the card." />
</p>

## Results

I measured the main design choices before settling on them. The evals have 43 cases: 8 for tuning the prompt and 35 held out for reporting. Code checks whatever code can check, and an Opus 5.5 grader scores the rest from 1 to 5.

| Question                               | Measured                                                      | Decision                                                |
| -------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------- |
| Is Haiku good enough?                  | 20× cheaper and about as accurate, but less clear (see below) | Keep Sonnet                                             |
| Should Claude look up the deck itself? | Tool loop: $0.0102, 4.0 s. Lookup in code: **$0.0048, 3.1 s** | Look it up in code, since the lookup always runs        |
| Is streaming worth it?                 | First content after **0.93 s**, full card after 2.65 s        | Stream partial cards, save only the validated final one |
| Does prompt caching pay off?           | Eval runs cost **45% less** ($0.42 → $0.23)                   | Cache in evals; in the app, lookups are too far apart   |

Sonnet 5.5 and Haiku 5.5 on the 35 held-out cases, 3 runs each, with the same prompt and grader:

|                      | Sonnet 5.5 | Haiku 5.5 | Difference (95% range) |
| -------------------- | ---------- | --------- | ---------------------- |
| Accuracy (1–5)       | 4.66       | 4.60      | -0.06 ± 0.16           |
| Clarity (1–5)        | **4.60**   | 4.33      | **-0.27 ± 0.13**       |
| All code checks pass | 91%        | 95%       | not meaningful         |
| Cost per card        | $0.0049    | $0.00025  | 20× cheaper            |

The full Sonnet run is in [`baseline-holdout-sonnet.json`](apps/api/src/evals/results/baseline-holdout-sonnet.json). [`LOG.md`](LOG.md) has the experiments and what I learned from them.

## How it works

```mermaid
flowchart LR
  web["Web app<br/>React + Vite"]
  chat["Claude Code or<br/>Claude Desktop"]
  mcp["MCP server<br/>read-only, on your machine"]
  subgraph server["One server, Docker Compose"]
    caddy["Caddy<br/>HTTPS"]
    api["API (Hono)<br/>login, daily limit"]
    db[("Postgres<br/>deck")]
  end
  claude["Claude API<br/>Sonnet 5.5"]

  web -->|"word + sentence"| caddy
  caddy -->|"partial cards (SSE)"| web
  chat <-->|"quiz me on<br/>this week's words"| mcp
  mcp <-->|"saved cards"| caddy
  caddy <--> api
  api <-->|"earlier sentences,<br/>finished card"| db
  api -->|"prompt + schema"| claude
  claude -->|"streamed JSON"| api
```

- **One schema everywhere.** A Zod schema in [`packages/shared`](packages/shared/src/explanation.ts) defines the card. Claude's output format, the final validation and the web app's types all come from it.
- **Partial cards are only a preview.** The final card is checked for truncation and validated before it is saved.
- **Spending is capped.** The app has a login and a daily limit counted in Postgres. Closing the tab cancels the Claude request.
- **The deck works in a chat too.** A read-only [MCP server](docs/mcp.md) lets Claude Code or Claude Desktop quiz me on my saved words. It uses the same HTTP API as the web app, so only the API touches the database.
- **It's deployed** on one small AWS Lightsail server with HTTPS and daily snapshots ([details](docs/deploy.md)). The live app needs a password, because every card costs money.

I wrote the Claude API code ([`apps/api/src/llm`](apps/api/src/llm) and the [eval grader](apps/api/src/evals/grade.ts)) by hand. Claude Code helped with the rest, and [a hook](.claude/hooks/protect-llm-code.mjs) blocks it from editing those files.

**Stack:** TypeScript · Hono · React + Vite · Postgres · Zod · Claude API · MCP · Vitest · Docker · GitHub Actions

## Run it locally

You need Node 22+, pnpm, Docker and a [Claude API key](https://console.anthropic.com).

```sh
cp .env.example .env      # then fill in ANTHROPIC_API_KEY
pnpm install
pnpm db:up                # Postgres on localhost:5432
pnpm db:migrate
pnpm dev                  # open http://localhost:5173
```

`pnpm test` needs no API key. `pnpm eval` calls Claude and costs money: about $0.25 for the default 8 cases × 3 runs.

More: [development](docs/development.md) · [MCP server](docs/mcp.md) · [deploy](docs/deploy.md) · [roadmap](ROADMAP.md) · [experiment log](LOG.md)

License: [MIT](LICENSE)
