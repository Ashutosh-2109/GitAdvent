# AGENTS.md — read this first

Onboarding for AI coding agents (Claude Code, Cursor, Copilot, Codex, …) and new teammates.
Full design rationale: [docs/architecture.md](docs/architecture.md). Live demo script and pre-demo checklist: [docs/demo.md](docs/demo.md). This file is the working rules.

## What we're building

**GitAdvent** is Advent of Code for an org's own GitHub issues. It's a VIT student-chapter hackathon project, and the **live demo is Fri 11 Dec 2026**, so scope is tight.

- A maintainer's AI agent (e.g. Claude Code on a schedule) connects to **our MCP server**. It sorts open issues into Easy/Medium/Hard and schedules them into a season of 7–14 days.
- Each day, 3 issues unlock at a fixed time (IST), one per difficulty. **Season issues** stay live for the whole season.
- A member **claims** an issue, which locks it for a set time. A comment is posted on GitHub *from the member's own account*. Season-issue claims must be **renewed daily**, up to N days. A member can release a claim at any time.
- **Stars:**
  - Star 1: the claimer opens a PR that links the issue ("Closes #N") while the claim is live.
  - Star 2: that PR is merged.
  - Star colors: easy = green, medium = amber, hard = magenta, merge = purple, season PR = blue, season merge = pink (values in `packages/ui/src/palette.css`).
- Leaderboards per track (Easy/Medium/Hard/Season, plus Overall). A streak is consecutive days with at least one star.
- **There is no website.** The whole product is a **Chrome extension**:
  - a compact **popup**;
  - **Pro mode**: the Chrome Side Panel, with GitHub resized to the left. Actions in the panel drive the GitHub tab.
  - a **content script** that highlights challenge issues on github.com, with live countdowns.
  - Maintainers get a **Manage** tab in Pro mode.

## Repo map and ownership

pnpm monorepo. Stay inside the folder you're asked to work on.

| path | owner | contents |
|---|---|---|
| `packages/shared` | both devs | **The contract.** Domain enums, zod API schemas (`api.ts`), pure business rules (`rules/`), fixtures |
| `packages/ui` | designers | Display-only React components, `palette.css` (all colors), `github-highlights.css`, Ladle stories |
| `packages/db` | designer | Supabase migrations, seed, generated `database.types.ts` |
| `apps/extension` | Dev A | WXT (MV3) + React: `entrypoints/` (background, popup, sidepanel, github.content), `src/` (api client, hooks, views, github DOM) |
| `apps/api` | Dev A | Hono API on Vercel: auth, claims, stars, webhooks, cron |
| `packages/core` | Dev A, except `scheduling/` + `merge-policy/` (Dev B) | Server services shared by the API and MCP (Supabase, GitHub App) |
| `apps/mcp` | Dev B | MCP servers (Streamable HTTP) for maintainers' agents: Issue Maintainer at `/mcp`, PR Review & Merge at `/mcp/pr-review`. Its Hono app is mounted into `apps/api`, so it deploys with the API (no Vercel project of its own) |

## Rules agents must follow

1. **Contract changes need both devs.** Any edit to `packages/shared` or a migration in `packages/db` changes the contract the extension, API and MCP all depend on. Say so explicitly in your summary or PR.
2. **Business rules live only in `packages/shared/src/rules/`.** Pure functions with vitest tests. Never re-implement claim expiry, star awarding, streaks, unlock times or comment text elsewhere: import them.
3. **API shapes come from `packages/shared/src/api.ts` zod schemas.** Don't hand-write response types in the extension, API or MCP. The extension's client parses every response with these schemas.
4. **`packages/ui` components only display.** They take props and fire callbacks. No fetching, no `chrome.*`, no app state. Data and logic go in `apps/extension/src/hooks` and `src/views` (containers).
5. **Colors only through tokens.** Edit `packages/ui/src/palette.css`, and use Tailwind classes like `bg-surface`, `text-fg-muted`, `text-star-easy`, `border-l-hl-today`. No hex values in components.
6. **All GitHub DOM selectors go in `apps/extension/src/github/selectors.ts`.** GitHub changes its markup often, so keep fixes there. Only style our own `data-gitadvent-*` attributes, never GitHub's classes.
7. **The extension never talks to Supabase directly.** Everything goes through `apps/api`. The DB has RLS on and no policies; only the server's service role reads and writes it.
8. **Unlocking and expiry are derived from timestamps, not cron.** A challenge is visible when `unlock_at <= now()`. A claim is live when `status='pr_linked'`, or when `status='active'` and `expires_at > now()`. There is intentionally **no `scheduled` status**. `/cron/sweep` only handles side effects, such as editing comments on expiry.
9. **Double claims are prevented in the DB** by a partial unique index on `claims(challenge_id) where status in ('active','pr_linked')`. Treat a unique-violation as `already_claimed`.
10. **The claim comment footer is mandatory.** `buildClaimComment()` always appends "Claimed via GitAdvent · locked until …". Custom text can't remove it.
11. **Merging happens only when an agent asks for it.** The webhook hooks (`mergePolicy` in `packages/core/src/merge-policy/`) are still no-ops, so nothing merges on PR events. The `/mcp/pr-review` tool `merge_pull_request` can merge, but only if `merge_policies` allows it (default `approval_required`) and every eligibility check passes. Don't wire merging into webhooks or the API unless asked.
12. **Never commit secrets.** No `.env` files, no `*.pem`. Templates are in `.env.example` and `apps/extension/.env.example`.

## Commands

```bash
pnpm install
pnpm test                 # vitest — packages/shared rules + apps/api (webhook, manage, sweep)
pnpm typecheck            # all packages
pnpm ui                   # Ladle: every UI component with fixtures (designers start here)
pnpm dev:ext              # extension dev build in Chrome (set VITE_MOCK=1 in apps/extension/.env to skip the backend)
pnpm dev:api              # API on http://localhost:8787 (reads root .env)
pnpm db:types             # regenerate packages/db/src/database.types.ts from Supabase
pnpm seed:demo            # (re)seed the live demo season; --reset wipes its challenges/claims/stars first, --unlock-in N makes a spare issue unlock in N min
```

Before you finish a change, run `pnpm typecheck && pnpm test`. If you touched `apps/extension`, also run `pnpm --filter @gitadvent/extension build`.

**Mock mode** (`VITE_MOCK=1`) serves `packages/shared/src/fixtures.ts` instead of the API. Fixture challenges are mapped onto issues #41–#47 of whatever repo you're browsing.

## How the pieces talk

- **popup / side panel → `apps/api`** through `apps/extension/src/api/client.ts`, using a bearer session JWT.
- **content script → background → API.** Content scripts can't call our API directly. Typed messages are defined in `src/messaging/protocol.ts`.
- **Refresh signal:** `dataVersion` in `chrome.storage` (`src/session.ts`). It's bumped after every action and by a 60s alarm, and every view and the content script refetch when it changes.
- **GitHub → `apps/api /webhooks/github`.** Deduped on `webhook_deliveries` (a repeat answers 200 and does nothing; a failed delivery is forgotten so "Redeliver" retries it). PR opened, edited or reopened finds the linked issues (installation GraphQL `closingIssuesReferences`, else `parseClosingRefs`) and runs `evaluatePrLinked`: star 1, claim `pr_linked`, challenge `pr_open`, claim comment edited, `mergePolicy.onPullRequestLinked`. Merged runs `evaluatePrMerged`: star 2, challenge `merged`, claim `done`. Closed unmerged releases the claim pinned to that PR and reopens the challenge (PR star kept). `issues.closed` closes the challenge (never over `merged`); `installation*` upserts orgs and repos. Stars are idempotent through unique(member, challenge, kind).
- **Maintainer's agent → `apps/mcp`**, served by the API deployment at https://gitadvent-api.vercel.app/mcp and `/mcp/pr-review` (`apps/api/src/app.ts` mounts `@gitadvent/mcp/app` before the member router). Bearer API key (`api_keys`), then `@gitadvent/core` scheduling (`/mcp`) or `mergeAgent` (`/mcp/pr-review`). The Manage tab uses the same scheduling functions. Setup: [docs/mcp-setup.md](docs/mcp-setup.md).

## Current status (update this section as work lands)

- ✅ Monorepo, shared contract and rules (tested), UI kit with stories, extension skeleton working on mock data.
- ✅ API member routes are live: `/auth/github/exchange` (GitHub App user token stored in `github_tokens`, refreshed by `userOctokit()` in `packages/core/src/github/user-tokens.ts`), `/me`, `/orgs/:org/today`, `/repos/:owner/:repo/challenges`, claim/renew/release (comment posted and edited as the member; rolled back if GitHub refuses), `/seasons/:id/leaderboard` and `/calendar`. Row → contract mapping is in `apps/api/src/data.ts`, handlers in `apps/api/src/routes/`.
- ✅ Deployed on Vercel from `main` of the prayagxplorer fork: API at https://gitadvent-api.vercel.app (esbuild bundle, see `apps/api/vercel.json`), Ladle gallery at https://gitadvent-ui.vercel.app. The GitHub App webhook points at the API. **Deploys:** Vercel builds from the mirror fork `prayagxplorer/GitAdvent`, whose `main` is synced from this repo's `main` every ~10 min (fork Actions → "Sync from upstream" → Run workflow to deploy now). Always push here, never to the fork. After a key rotation run `node scripts/vercel-env-sync.mjs`; after a URL change run `pnpm --filter @gitadvent/core set:webhook <api url>`.
- ✅ Supabase schema v1 migrated; `pnpm seed:demo` seeds "Winter Season 2026" from real issues #1–#12 of prayagxplorer/VIT.alumni.
- ✅ Extension UI matches the final Figma design ("final" row of https://www.figma.com/design/ouX0rbnUN7TxWFWUHs6Z4g): dark-only theme in `palette.css`, Inter + IBM Plex Mono bundled, icons exported to `packages/ui/src/icons/` and drawn as CSS masks (`<Icon>`), one Ladle story per frame under **Screens**. The bell's notifications are derived client-side from the season's challenges (`apps/extension/src/hooks/notifications.ts`, seen keys in `chrome.storage`); there is no notifications API. Manage rows with a live claim, an open PR or a merge are locked.
- ✅ Extension builds against the live API (`VITE_MOCK=0`). The ID is pinned to `ccjlomdhaabkchcnffommkcgkeeklhpj` through `EXTENSION_KEY` (`wxt.config.ts` loads `.env` itself). Teammate install and troubleshooting: `docs/testing-live.md`.
- ✅ MCP server and scheduling service merged (#2). **Live** on the API deployment: https://gitadvent-api.vercel.app/mcp (Issue Maintainer) and https://gitadvent-api.vercel.app/mcp/pr-review. Keys come from `pnpm --filter @gitadvent/mcp create-key <org>` or the Manage tab; connecting Claude Code and a recurring `plan_season` run are covered in `docs/mcp-setup.md`.
- ✅ PR Review & Merge Agent MCP (`/mcp/pr-review`) merged (#5): PR discovery, review, comments, policy-gated merge and close, plus `merge_policies` / `merge_approvals` / `merge_agent_activity` tables.
- ✅ Migration `20261210000000_pr_merge_agent.sql` is applied: `merge_policies`, `merge_approvals` and `merge_agent_activity` exist on the live Supabase (read-only check, 10 Dec). The `/mcp/pr-review` tools have not been exercised against a real PR yet.
- ⏳ Nothing sets `merge_approvals.status = 'approved'` yet (no Manage-tab or API route), so in `approval_required` mode merges stay pending. The "verified" `maintainer_login` on policy updates is a typed name checked against `org_roles`, not proof of identity.
- ✅ `/webhooks/github` awards stars and moves claims/challenges: `apps/api/src/routes/webhooks.ts`, tested by replaying payloads in `apps/api/test/` (`pnpm test`). **Not yet run end to end on real GitHub**: as of 10 Dec no `pull_request` delivery has reached the API (the App is subscribed to `issues` + `pull_request`); the dry run in `docs/demo.md` is the first live test. Not handled yet: `issues.reopened`; claims on an issue closed by hand stay live until they expire; `pull_requests.challenge_id` keeps only the last challenge when one PR closes several; a PR closed unmerged edits the claim comment with the generic "released" text (a PR-specific text would need a new shared comment rule).
- ✅ Maintainer routes (Manage tab) are live in `apps/api/src/routes/manage.ts`: `GET /seasons/:id/schedule`, `PATCH /seasons/:id`, `PATCH`/`DELETE /challenges/:id`, `GET`/`POST /orgs/:org/seasons`, `POST /orgs/:org/api-keys`. Each answers 403 unless `org_roles` says maintainer, and writes go through `@gitadvent/core` `scheduling` / `createOrgApiKey`. Tested in `apps/api/test/manage.test.ts`.
- ✅ `org_roles` refresh in `apps/api/src/roles.ts` (`syncOrgRoles`): `/me` and every maintainer route re-check rows older than 1h. Owner of a personal-account "org" (the demo) = maintainer; for real orgs, org membership role `admin` = maintainer (installation token, needs the Members read permission). If GitHub can't answer, the cached row is kept. `/me.orgs` = orgs of the seasons the member joined (draft or active) plus installed orgs the member maintains.
- ✅ Season lifecycle: `SeasonPatch` (name, status) and `SeasonCreate.status` in `api.ts`; allowed moves are `canChangeSeasonStatus` in `packages/shared/src/rules/season.ts` (draft → active/ended, active → ended, ended is final). `PATCH /seasons/:id` goes through core `scheduling.updateSeason`. An org has at most one active season (core refuses a second, on create and on activate). The Manage tab's form starts a season as `active`, and when there's no active season it lists drafts (`GET /orgs/:org/seasons`) with a **Start season** button. No UI to end a season yet (PATCH `{status:"ended"}` works).
- ✅ Onboarding a project: the GitHub App `gitadvent-prayag-01` is public. **Profile (avatar) → Add your project** and **Manage → Change repos on GitHub** open `github.com/apps/<slug>/installations/new` (`apps/extension/src/install.ts`, slug from `VITE_GITHUB_APP_SLUG`). The install webhook adds the org and repos; the owner / org admins become maintainers on their next `/me`.
- ✅ `POST /cron/sweep` (`apps/api/src/routes/cron.ts`, `Authorization: Bearer $CRON_SECRET`) flips dead `active` claims to `expired` (shared `isClaimLive`) and edits their comments as the member (`buildExpiredComment`). It's a side effect only: expiry is already derived from `expires_at`. Scheduled every 15 min by the Vercel Schedule `cron-sweep` (path target, POST) in `apps/api/vercel.json`; 15 min is the Hobby minimum, so comments can lag expiry by up to ~30 min with jitter. Follow-up if that matters: Supabase `pg_cron` + `pg_net` calling it every 5 min, or a Pro plan. Tested in `apps/api/test/sweep.test.ts`.
- 🔀 **Invite codes (branch `feat/invite-codes`, not on `main` yet; contract change, both devs review).** Seasons are private like Advent of Code leaderboards: one code per season (`seasons.invite_code`, `XXXX-XXXX`, no 0/O/1/I/L; rules in `packages/shared/src/rules/invite-code.ts`), and `season_members` records who joined. Core `createSeason` generates the code and auto-joins the creator plus the org's maintainers; the MCP `create_season` result and `get_seasons` include `invite_code`. `POST /seasons/join {code}` (idempotent; `invalid_code` 404, `season_ended` 409; drafts joinable), `POST /seasons/:id/invite-code` rotates (maintainers; old code dies, members stay). Claiming needs membership (`not_a_member` 403); the leaderboard lists members only; `/repos/:o/:r/challenges` (the content script's highlights) only returns joined seasons. Maintainer responses carry `ManagedSeason.inviteCode`; member reads never do. Extension: onboarding screen while `/me.joinedSeasons` is empty (`src/views/onboarding.tsx`), invite-code card with Copy/Regenerate in Manage, "Join another leaderboard" in the profile. Mock: `VITE_MOCK_ONBOARDING=1`, codes `XMAS-STAR` / `PAST-WNTR` (ended). **Migration `20261211000000_season_invite_codes.sql` is not applied yet**; it backfills codes and members (anyone with a claim or star, plus maintainers) and gives `invite_code` a DB default, so `main`'s code keeps working once it's applied. Deploy order: migration → API → extension (a new extension build fails to parse `/me` from an old API).
- ⏳ Live demo (Fri 11 Dec) script and checklist: [docs/demo.md](docs/demo.md). As of 10 Dec: the claimer account (Ashutosh-2109) has no stored GitHub token (not signed in to the extension yet), the stage issue #13 is still scheduled from an MCP test (`pnpm seed:demo --reset` frees it), and the full-flow dry run hasn't happened.

## Defaults already decided (don't re-ask)

- TypeScript everywhere. Supabase plus Vercel. A GitHub App with webhooks. Hosted MCP.
- The data model is multi-org ready; the demo uses one org.
- Maintainer = owner of a personal-account "org", or `admin` org membership role on a real org (`apps/api/src/roles.ts`). Repo-level maintain permission is not checked.
- Daily claim length: set by the agent per issue, else E 3h / M 6h / H 12h. Season claims: renew every 24h, capped at `max_claim_days` (default 3).
- Claim limit: 1 live daily claim plus 1 live season claim per member.
- A PR closed without merging keeps its PR star, and the issue reopens.
- Unsolved daily issues stay open as "backlog" and still earn stars.
- Leaderboard: plain star count; ties go to whoever reached it first.
