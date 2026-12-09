# 🎄 GitAdvent

Advent of Code, but for your org's own GitHub repos. It's a Chrome extension: a compact popup plus a **Pro mode** side panel next to GitHub. An AI agent schedules real issues through our MCP server, and members claim them, open PRs and earn stars.

Full design: [docs/architecture.md](docs/architecture.md) · Working rules for AI agents and new teammates: [AGENTS.md](AGENTS.md)

## Who owns what

| folder | owner | what |
|---|---|---|
| `apps/extension` | Dev A | WXT + React: popup, side panel, github.com content script |
| `apps/api` | Dev A | Hono API: auth, claims, stars, webhooks, cron |
| `packages/core` | Dev A (`scheduling/`, `merge-policy/` → Dev B) | server services shared by api + mcp |
| `apps/mcp` | Dev B | hosted MCP server for maintainers' agents |
| `packages/db` | Designer | Supabase schema, migrations, seed |
| `packages/ui` | Designer | **how everything looks**: components + `palette.css` |
| `packages/shared` | both devs | the contract: types, zod schemas, rules, fixtures |

Changes to `packages/shared` or `packages/db` need review from both devs (see `.github/CODEOWNERS`).

## Getting started

```bash
pnpm install
pnpm test          # rules unit tests
pnpm typecheck
```

**Designers (UI):** run `pnpm ui` and open the Ladle URL. Every component renders from sample data. Change colors in `packages/ui/src/palette.css` and layouts in `packages/ui/src/components/*`. Components only take props, so you can't break the logic.

**Extension without a backend:**

```bash
cp apps/extension/.env.example apps/extension/.env   # VITE_MOCK=1
pnpm dev:ext       # opens Chrome with the extension loaded
```

In mock mode, the sample challenges are mapped onto issues #41–#47 of whichever repo you're browsing. Open the issues list of any repo with that many issues to see every highlight state.

**API:** `cp .env.example .env`, fill it in, then run `pnpm dev:api` (http://localhost:8787).

**Database:** see [packages/db/README.md](packages/db/README.md).

**MCP:** see [apps/mcp/README.md](apps/mcp/README.md).
