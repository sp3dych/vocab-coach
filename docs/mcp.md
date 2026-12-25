# MCP server

`apps/mcp` lets Claude Code, Claude Desktop or any other MCP client read the deck: "quiz me on this week's words".

| Name          | Kind   | What it does                                                                |
| ------------- | ------ | --------------------------------------------------------------------------- |
| `search_deck` | tool   | List saved words, filtered by text, number of days or CEFR level            |
| `get_card`    | tool   | The full cards for one word, one for each sentence it was met in            |
| `quiz`        | prompt | A quiz on recent words (`days`, default 7). In Claude Code it is a command. |

It runs on your machine over stdio and reads the deck through the HTTP API, like the web app does, so only the API
touches the database. It is read-only: explaining a new word costs money, so that stays in the app.

## Settings

Both are optional and are read from the shell or the root `.env`.

| Variable         | Default                 | Meaning                                                            |
| ---------------- | ----------------------- | ------------------------------------------------------------------ |
| `VOCAB_API_URL`  | `http://localhost:3001` | The API to read from, without a path. A remote one must use https. |
| `VOCAB_PASSWORD` | none                    | That API's `APP_PASSWORD`. Not needed locally with login off.      |

With the defaults the API must be running (`pnpm dev`), and the deck is the one that API uses: normally the
`vocab_coach_dev` database. To review the real deck, set both variables for the deployed app.

## Claude Code

[`.mcp.json`](../.mcp.json) registers the server for this repo. Run `pnpm install`, start `claude` in the repo root and
approve `vocab-coach` when asked; `/mcp` shows its status.

## Claude Desktop

Add this to `claude_desktop_config.json` (Settings → Developer → Edit Config) with your own path to the repo, then
restart the app. If it can't find `node`, use the full path that `which node` prints.

```json
{
  "mcpServers": {
    "vocab-coach": {
      "command": "node",
      "args": [
        "--import",
        "/path/to/vocab-coach/node_modules/tsx/dist/loader.mjs",
        "/path/to/vocab-coach/apps/mcp/src/index.ts"
      ]
    }
  }
}
```
