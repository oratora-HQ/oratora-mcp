# @oratora/mcp

Model Context Protocol server for [Oratora](https://app.oratora.live) — create
forms, quizzes and live games in your account from Claude Code and other MCP
clients.

## Install

Configured automatically by the Oratora Claude plugin. To run standalone:

```bash
ORATORA_API_KEY=... npx -y @oratora/mcp
```

## Environment

| Var | Default | Purpose |
|---|---|---|
| `ORATORA_API_KEY` | — | API key from your Oratora account (required) |
| `ORATORA_API_URL` | `https://app.oratora.live` | API base URL |

## Develop

```bash
pnpm install
pnpm build       # tsc -> dist/
pnpm start       # node dist/index.js
```

Released in lockstep with the Claude plugin — see `release.sh`.

## License

MIT
