# 🎄 GitAdvent

**Advent of Code, but the puzzles are your org's real GitHub issues.**

An AI agent picks open issues from a project and unlocks a few each day, sorted into Easy, Medium and Hard. Contributors claim an issue, open a pull request and earn stars, and a leaderboard tracks who solved what. Everything happens inside a Chrome extension that sits next to GitHub, so there's no separate website to visit.

Built for a VIT student-chapter hackathon (live demo: 11 Dec 2026).

## 🔗 Live links

| | Link | What it is |
|---|---|---|
| 📖 **User guide** | **https://gitadvent-guide.vercel.app** | Start here: install steps, screenshots and how to play |
| 🧩 **Chrome extension** | [Download .zip](https://gitadvent-guide.vercel.app/downloads/gitadvent-extension.zip) | Unzip, then load it in `chrome://extensions` → *Load unpacked* ([steps](https://gitadvent-guide.vercel.app)) |
| 🤖 **GitHub App** | https://github.com/apps/gitadvent-prayag-01 | Install it on a repo to run a GitAdvent season there |
| ⚙️ **API** | https://gitadvent-api.vercel.app ([`/health`](https://gitadvent-api.vercel.app/health)) | Backend for the extension and GitHub webhooks |
| 🧠 **MCP: Issue Maintainer** | `https://gitadvent-api.vercel.app/mcp` | Lets an AI agent find, classify and schedule issues |
| 🔍 **MCP: PR Review & Merge** | `https://gitadvent-api.vercel.app/mcp/pr-review` | Lets an AI agent review PRs and merge them when policy allows |
| 🎨 **UI component gallery** | https://gitadvent-ui.vercel.app | Every screen and component of the extension, rendered from sample data |
| 🧪 **Demo repo** | [prayagxplorer/VIT.alumni issues](https://github.com/prayagxplorer/VIT.alumni/issues) | The real repo the demo season is built from |

> The MCP endpoints need an API key (see [Connect an AI agent](#-connect-an-ai-agent)). The gallery is the quickest way to see the UI without installing anything.

## ✨ What it does

**For contributors**
- 🗓️ **Daily challenges.** Every day at a fixed time (IST), three issues unlock: one Easy, one Medium, one Hard. **Season issues** are bigger tasks that stay open the whole season.
- 🔒 **Claim an issue.** Claiming locks it for you for a few hours and posts a comment on GitHub from your own account, so nobody else works on it at the same time.
- ⭐ **Earn stars.** ⭐ 1 when you open a PR that closes the issue, ⭐ 2 when the PR is merged. Each difficulty has its own star color.
- 🏆 **Leaderboards and streaks.** There are leaderboards for each track and an overall one, plus a streak for every day in a row you earn a star.
- 🎟️ **Private seasons.** You join a season with an invite code, like a private Advent of Code leaderboard.

**For maintainers**
- 🤖 **Your AI agent plans the season.** Connect Claude Code (or any MCP client) to our MCP server. The agent reads your open issues, rates their difficulty and schedules a 7–14 day season.
- 🛠️ **Manage tab.** You can create, start and edit seasons, move challenges around and share the invite code, all from the extension.
- ✅ **Policy-gated merging.** A second MCP server reviews PRs, checks tests, conflicts and branch protection, and only merges when your merge policy allows it.

**In the browser**
- 🪟 **Popup** for a quick look at today's challenges.
- 📐 **Pro mode** opens Chrome's side panel with GitHub alongside it. Buttons in the panel drive the GitHub tab.
- 🖍️ **Highlights on github.com.** Challenge issues are marked right in GitHub's issue list, with live countdowns.

## 🏗️ How it works

```mermaid
flowchart LR
    Agent["🤖 Maintainer's AI agent<br/>(Claude Code)"] -- MCP --> MCP["apps/mcp<br/>MCP servers"]
    Ext["🧩 Chrome extension<br/>popup · side panel · github.com"] -- REST + JWT --> API["apps/api<br/>Hono on Vercel"]
    GH["🐙 GitHub"] -- webhooks --> API
    MCP --- API
    API --> DB[("🗄️ Supabase<br/>Postgres")]
    API -- GitHub App --> GH
    MCP -- GitHub App --> GH
```

1. A maintainer installs the **GitHub App** on a repo, and their AI agent schedules issues through the **MCP server**.
2. A contributor signs in to the **extension** with GitHub, joins a season with its invite code and claims an issue. The API posts the claim comment as that contributor.
3. When they open a PR saying `Closes #N`, a GitHub **webhook** reaches the API, which awards star 1. When the PR is merged, it awards star 2.
4. The leaderboard, streaks and highlights update right away in every open view.

Some design choices worth noting:
- **One shared contract.** The API shapes are zod schemas in `packages/shared`. The API, the MCP server and the extension all import them, and the extension checks every response against them.
- **The business rules are pure, tested functions**: claim expiry, star awarding, streaks, unlock times and comment text. Nothing else re-implements them.
- **Unlocks and expiry come from timestamps, not cron jobs.** A challenge is visible once `unlock_at <= now()`. The scheduled job only handles side effects, such as editing the comment when a claim expires.
- **The database prevents double claims** with a partial unique index, so two people can never hold the same issue, even under a race.
- **Webhooks are idempotent.** Deliveries are deduplicated and stars are unique per member, challenge and kind, so a redelivered event never awards a star twice.

Full design write-up: [docs/architecture.md](docs/architecture.md).

## 🧰 Tech stack

| Layer | Tech |
|---|---|
| Extension | [WXT](https://wxt.dev) (Manifest V3), React 19, Tailwind CSS v4, Chrome Side Panel API |
| API | [Hono](https://hono.dev) on Vercel Functions, JWT sessions (`jose`), Vercel Schedules for the cleanup job |
| AI agent interface | [Model Context Protocol](https://modelcontextprotocol.io) SDK over Streamable HTTP, 44 tools across 2 servers |
| GitHub | GitHub App (`@octokit/app`): webhooks, installation tokens, user-to-server tokens |
| Data | Supabase Postgres with row-level security (only the server can access it) |
| Shared | TypeScript everywhere, zod schemas, Vitest |
| Design | Figma → design tokens in `palette.css`, [Ladle](https://ladle.dev) component gallery |
| Tooling | pnpm workspaces monorepo |

## 🤖 Connect an AI agent

Create an API key in the extension (**Manage** tab) or with `pnpm --filter @gitadvent/mcp create-key <org>`, then:

```bash
claude mcp add --transport http gitadvent https://gitadvent-api.vercel.app/mcp \
  --header "Authorization: Bearer <your-api-key>"
claude mcp add --transport http gitadvent-pr https://gitadvent-api.vercel.app/mcp/pr-review \
  --header "Authorization: Bearer <your-api-key>"
```

Then ask it to plan a season. The full setup, including recurring runs, is in [docs/mcp-setup.md](docs/mcp-setup.md), and the [guide](https://gitadvent-guide.vercel.app) lists every tool.

## 📁 Repository layout

```
apps/
  extension/   Chrome extension (WXT + React): popup, side panel, github.com content script
  api/         Hono API: auth, claims, stars, webhooks, cron; also serves the MCP routes
  mcp/         MCP servers for maintainers' AI agents
packages/
  shared/      The contract: domain types, zod API schemas, pure business rules, fixtures
  core/        Server services shared by api + mcp (Supabase, GitHub App, scheduling, merge policy)
  ui/          Display-only React components and the color palette (Ladle stories)
  db/          Supabase migrations, seed data, generated DB types
docs/          Architecture, demo script, setup guides, the user guide site
```

| Folder | Owner |
|---|---|
| `apps/extension`, `apps/api`, `packages/core` | Dev A |
| `apps/mcp`, `packages/core/{scheduling,merge-policy}` | Dev B |
| `packages/ui`, `packages/db` | Designers |
| `packages/shared` | Both devs (contract changes need both to review, see `.github/CODEOWNERS`) |

## 🚀 Run it locally

Requirements: Node 22+ and pnpm.

```bash
pnpm install
pnpm test          # business rules + API (webhooks, manage routes, sweep, invite codes)
pnpm typecheck
```

**See the UI only (no backend):**
```bash
pnpm ui            # Ladle gallery with every component and screen
```

**Run the extension on sample data:**
```bash
cp apps/extension/.env.example apps/extension/.env   # VITE_MOCK=1
pnpm dev:ext       # opens Chrome with the extension loaded
```
In mock mode the sample challenges appear on issues #41–#47 of any repo you browse.

**Full stack:** copy `.env.example` to `.env`, fill in your Supabase and GitHub App credentials, then run `pnpm dev:api` (http://localhost:8787). See [packages/db/README.md](packages/db/README.md) for the database and [docs/github-app.md](docs/github-app.md) for the GitHub App.

## 📚 More docs

- [User guide](https://gitadvent-guide.vercel.app): installing and using the extension
- [docs/architecture.md](docs/architecture.md): design and data model
- [docs/mcp-setup.md](docs/mcp-setup.md): connecting a maintainer's AI agent
- [docs/testing-live.md](docs/testing-live.md): installing the live build and troubleshooting
- [docs/demo.md](docs/demo.md): live demo script
- [AGENTS.md](AGENTS.md): working rules for contributors and AI coding agents
