# @oratora/mcp

Model Context Protocol server for [Oratora](https://app.oratora.live) — create
forms, quizzes and live games in your account from Claude Code and other MCP
clients.

## Remote server (no install)

Oratora also hosts this server at `https://app.oratora.live/api/mcp`
(Streamable HTTP). Clients sign in with OAuth 2.1 (PKCE S256, dynamic client
registration), so no API key is needed:

```bash
claude mcp add --transport http oratora https://app.oratora.live/api/mcp
```

Then run `/mcp` in Claude Code to sign in. In claude.ai or Claude Desktop, add
the same URL as a custom connector. Full guide: https://oratora.live/claude

## Install (local stdio)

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
