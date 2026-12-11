# GitAdvent — Architecture & Build Plan

## Context
A VIT chapter hackathon project, due **Fri Dec 11 2026 at night**, with a **live end-to-end demo**. GitAdvent turns an org's open GitHub issues into an Advent-of-Code-style daily challenge calendar. A maintainer's AI agent (e.g. Claude Code on a schedule) sorts issues by difficulty and schedules them through our hosted MCP server. Members claim issues, earn colored stars for a linked PR (star 1) and its merge (star 2), and compete on leaderboards with streaks. **There is no website.** Everything members and maintainers see is a Chrome extension: a compact popup, plus a "Pro mode" side panel that controls the GitHub tab.

The repo is empty, so this plan sets up a structure that 4 people can work on in parallel without blocking each other:
- **Dev A:** all development except MCP and the DB. That covers the extension, the API, webhooks, claim logic and the sweep cron.
- **Dev B:** the MCP server and tools, plus upcoming features such as auto-merge.
- **Designers:** the DB (Supabase schema/migrations) and the redesign of Dev A's basic UI. They are strong at design but new to development.

## Architecture overview
```
┌──────────── Chrome Extension (Dev A logic / Designer UI) ────────────┐
│ popup (compact) │ sidepanel (Pro mode) │ content script on github.com │
│            ╲          │          ╱   typed messages                  │
│             background service worker (auth, API client, cache, poll) │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTPS + session JWT
┌───────────────────────────────▼───────────┐     ┌──────────────────────────┐
│ apps/api (Dev A) — Hono on Vercel          │     │ apps/mcp (Dev B)          │
│ auth · claims · leaderboard · manage ·     │     │ Streamable HTTP MCP on    │
│ /webhooks/github · /cron/sweep             │     │ Vercel, maintainer API key│
└──────────────┬─────────────────────────────┘     └─────────────┬────────────┘
               └──────────── packages/core (domain services) ────┘
                         │ supabase-js (service role)   │ Octokit (GitHub App)
                 Supabase Postgres (Designer)      GitHub (App: webhooks, comments)
```
Main decisions:
- **The extension never talks to Supabase directly.** Every call goes through `apps/api` using the service role, and all tables have RLS on with no policies (deny by default). This keeps the designer-owned DB simple and safe.
- **Unlocking doesn't depend on a cron job.** Each challenge stores `unlock_at`, and member queries filter on `unlock_at <= now()`. Hidden issues are never returned, and the demo can unlock an issue live by setting its `unlock_at` 2 minutes ahead.
- **Claim expiry is derived from timestamps.** A claim counts as active only while `expires_at > now()`. A Supabase `pg_cron` job hits `/cron/sweep` every 5 minutes, but only for side effects: marking claims expired and editing the claim comment to say the issue is free.
- **Countdowns run in the client** from `expires_at`. The background worker polls every 60s with `chrome.alarms`, and on demand after every action.
- **Business rules live once, as pure functions** in `packages/shared` (star award, expiry, streak, closing-keyword parsing, unlock time). The API, the MCP server and the extension all import them, and vitest covers them.

## Monorepo layout (pnpm workspaces) and ownership
```
gitadvent/
  apps/
    extension/   Dev A    WXT + React + Tailwind (MV3)
    api/         Dev A    Hono on Vercel (Node runtime)
    mcp/         Dev B    @modelcontextprotocol/sdk, Streamable HTTP, on Vercel
  packages/
    shared/      Dev A+B  domain types, zod schemas (API + messages), rules, constants, fixtures
    core/        Dev A (scheduling/ + merge-policy/ = Dev B)  DB + GitHub services used by api & mcp
    db/          Designer Supabase migrations, seed.sql, generated database.types.ts
    ui/          Designer presentational React components + design tokens + Ladle stories
  docs/          setup, demo script, MCP agent setup, GitHub App manifest
  .github/CODEOWNERS
```
**Contract rule:** any change to `packages/shared` or a migration in `packages/db` needs review from both devs. Changing a contract is the only way one person can break another person's work.

## Making the designer redesign safe (UI split)
- `packages/ui` holds **display-only components only**. They take props, render, and raise callbacks (`onClaim`, `onRenew`). They contain no fetching, no `chrome.*` calls, and no state beyond UI state. Examples: `ChallengeCard`, `StarBadge`, `Countdown`, `LeaderboardTable`, `CalendarGrid`, `ClaimDialog`, `ScheduleTable`, `Tabs`, `Button`.
- `packages/ui/src/tokens.css` holds the design tokens as CSS variables (colors, star colors, highlight colors, radius, spacing, fonts). Tailwind config maps to those variables, so a redesign mostly means changing tokens and JSX/classes.
- Each component has a Ladle story (`*.stories.tsx`) built from `packages/shared/fixtures`. The designer runs `pnpm ui` and iterates without the backend, the extension or GitHub auth.
- `apps/extension` has **containers**: a hook (`useToday`, `useClaim`, ...) feeds a `packages/ui` component. Dev A's basic UI uses the same components, so the redesign is purely a change to `packages/ui`.
- **Mock mode:** with `VITE_MOCK=1`, the extension's API client returns fixtures, so Dev A builds the UI before the API exists.

## Domain model (DB — designer applies, Dev A reviews)
Migrations live in `packages/db/supabase/migrations/`. Running `pnpm db:types` regenerates the types, which `core` imports.

| table | key columns |
|---|---|
| `orgs` | github_org_id, login, installation_id |
| `repos` | org_id, github_repo_id, full_name, enabled |
| `members` | github_user_id, login, avatar_url |
| `github_tokens` | member_id PK, access_token, refresh_token, expires_at (user-to-server, 8h, refreshable) |
| `org_roles` | org_id, member_id, role `maintainer\|member`, checked_at (cached for 1h from GitHub perms) |
| `seasons` | org_id, name, starts_on, length_days (7–14), unlock_time (e.g. 18:00), timezone `Asia/Kolkata`, status `draft\|active\|ended`, defaults jsonb (claim minutes per difficulty, max_claim_days), **invite_code** (8 chars, unique, no look-alikes; default `gen_invite_code()`) |
| `season_members` | (season_id, member_id) PK, joined_at. Who joined the season with its invite code. Only members can claim its issues and appear on its leaderboard. The creator and the org's maintainers join on create |
| `challenges` | season_id, repo_id, issue_number, issue_node_id, title, url, type `daily\|season`, difficulty `easy\|medium\|hard` (null for season), day_number (null for season), unlock_at, claim_duration_minutes, max_claim_days, **auto_merge bool**, status `open\|pr_open\|merged\|closed` (no "scheduled": visibility = unlock_at <= now), source `agent\|maintainer`, agent_rationale. UNIQUE(season_id, repo_id, issue_number) |
| `claims` | challenge_id, member_id, status `active\|pr_linked\|released\|expired\|done`, claimed_at, expires_at, max_expires_at, last_renewed_at, comment_id, pr_number. **Partial UNIQUE(challenge_id) WHERE status IN ('active','pr_linked')**, which makes double claims impossible at the DB level |
| `pull_requests` | repo_id, number, author_member_id, challenge_id, claim_id, state, opened_at, merged_at |
| `stars` | member_id, season_id, challenge_id, kind `pr\|merge`, track `easy\|medium\|hard\|season`, earned_at, earned_on (IST date). UNIQUE(member_id, challenge_id, kind), so awarding is idempotent |
| `api_keys` | org_id, created_by, key_hash, prefix, last_used_at, revoked_at (for MCP) |
| `webhook_deliveries` | delivery_id PK (dedupes GitHub retries) |
| view `leaderboard` | season_id, track, member, star_count, last_star_at |

## Rules (in `packages/shared/src/rules/`, unit-tested)
- **Daily claim:** `expires_at = now + claim_duration_minutes`. The agent sets the duration; if it doesn't, the season defaults by difficulty are E 3h / M 6h / H 12h.
- **Season claim:** `max_expires_at = claimed_at + max_claim_days` (default 3). `expires_at = min(last_renewed_at + 24h, max_expires_at)`. A Renew button resets `last_renewed_at`. A missed renewal or reaching the max means the claim expires and the issue is free again, and anyone can claim it, including the same member.
- **Release:** allowed any time, and it edits the claim comment.
- **Claim limit:** default 1 active daily claim plus 1 active season claim per member. This is a constant, easy to change.
- **Star 1 (pr):** the PR author is the claimer, the PR links the issue (GraphQL `closingIssuesReferences`, falling back to regex on `close[sd]?|fix(e[sd])?|resolve[sd]?` #N), and the PR was opened while the claim was active. The claim becomes `pr_linked` (no expiry) and the challenge becomes `pr_open` but stays on the board.
- **Star 2 (merge):** awarded on `pull_request.closed` with `merged=true`, and the challenge becomes `merged`. If the PR is closed without merging, the claim is released and the challenge reopens; the PR star is kept, since attempts are rewarded.
- **Star colors** (constants plus tokens): easy-pr green, medium-pr yellow, hard-pr red, any daily merge purple, season-pr blue, season-merge pink. The last two are placeholders for the designers.
- **Streak:** consecutive IST dates with at least one star.
- **Leaderboard:** one tab per track (Easy/Medium/Hard/Season) plus Overall. Rank by star count; ties go to whoever reached it first (`last_star_at`).
- **Leftovers:** past-day daily issues stay claimable and earn stars. They show as "backlog" on the calendar.
- **Invite codes** (`rules/invite-code.ts`): 8 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no 0/O/1/I/L), stored normalized and shown as `XXXX-XXXX`. What members type is normalized (uppercase, spaces and dashes removed). One code per season, generated in core `createSeason`; rotating it kills the old code but keeps the members. Like Advent of Code private leaderboards.
- **Claim comment:** posted from the member's own account (user-to-server token). It's either the default template or custom text, and **always** ends with the footer `🎄 Claimed via GitAdvent · locked until <IST time>`. The same comment (`comment_id`) is edited on renew, release and expiry.

## apps/api (Dev A) — endpoints
All bodies are zod schemas exported from `packages/shared/src/api.ts`, and the extension's client is typed from them.
- `POST /auth/github/exchange {code}` swaps the code using the client secret, upserts the member, stores the tokens, and returns a session JWT (signed with `jose`).
- `GET /me` returns the profile, stars, streak, active claims, `joinedSeasons` (draft and active seasons the member joined; empty → the extension shows onboarding), `orgs` (orgs of joined seasons plus maintained orgs) and `maintainerOf`.
- `POST /seasons/join {code}` joins a season. Idempotent (`alreadyMember`). Unknown or rotated code → `invalid_code` (404); ended season → `season_ended` (409); drafts can be joined early.
- `GET /orgs/:org/today` returns the active season and the live challenges with claim state.
- `GET /repos/:owner/:repo/challenges` returns a compact map for the content script, from active seasons the member joined only.
- `POST /challenges/:id/claim {comment?}` (`not_a_member`, 403, unless the member joined the season), `POST /claims/:id/renew`, `POST /claims/:id/release`.
- `GET /seasons/:id/leaderboard?track=` (members only), `GET /seasons/:id/calendar`.
- Maintainer-only (checked through `org_roles`): `GET /seasons/:id/schedule` (includes hidden challenges), `PATCH /challenges/:id` (day, unlock_at, difficulty, type, duration, auto_merge), `DELETE /challenges/:id`, `GET/POST /orgs/:org/seasons`, `PATCH /seasons/:id` (name, status draft → active → ended), `POST /seasons/:id/invite-code` (a new code; the old one stops working, members stay), `POST /orgs/:org/api-keys` (an MCP key, shown once). Seasons in these responses are `ManagedSeason`s, which carry `inviteCode`; members' reads never include it.
- `POST /webhooks/github` verifies the signature, dedupes by delivery ID, and handles `pull_request` (opened/edited/reopened/closed), `issues.closed` (marks the challenge closed), and `installation*` (upserts orgs and repos).
- `POST /cron/sweep` (needs `CRON_SECRET`) expires stale claims and edits their comments.

## packages/core (shared backend services)
- `db.ts` creates the supabase-js client typed with `database.types.ts`.
- `github/app.ts` uses `@octokit/app`: installation tokens, user tokens with refresh, and the GraphQL helper for linked issues.
- `claims.ts`, `stars.ts`, `leaderboard.ts`, `seasons.ts` are owned by Dev A.
- `scheduling/` is owned by Dev B: `listCandidateIssues`, `scheduleChallenges` (batch upsert with validation), `updateChallenge`, `unschedule`. The API's Manage endpoints reuse these same functions, so the agent and maintainers follow identical rules.
- `merge-policy/` is owned by Dev B and is the **auto-merge extension point**. The webhook handler calls `onPullRequestLinked(challenge, pr)` and `onChecksCompleted(...)`, which do nothing for now. A future version will merge when `challenge.auto_merge` is set and the AI reviewer and checks pass. We ask for `contents: write` and `pull_requests: write` up front so orgs don't have to reinstall the app later.

## apps/mcp (Dev B)
- Serves Streamable HTTP at `/mcp` (Issue Maintainer MCP) and `/mcp/pr-review` (PR Review & Merge Agent MCP), authenticating with `Authorization: Bearer <api key>` mapped to an org via `api_keys`.
- **Issue Maintainer MCP (`/mcp`) tools:**
  - **Discovery:** `list_org_repos`, `list_open_issues`, `get_issue_details`, `get_repository_info`, `get_issue_activity`
  - **Analysis & quality:** `analyze_issue`, `classify_issue`, `generate_issue_summary`, `validate_issue_quality`
  - **Scheduling & seasons:** `get_seasons`, `create_season`, `schedule_issue`, `bulk_schedule_issues`, `get_scheduled_issues`, `update_schedule`, `remove_scheduled_issue`
  - **Monitoring:** `get_season_status`, `get_unclaimed_issues`, `get_expired_claims`, `check_issue_status`, `reschedule_conflicts`
  - **Prompt:** `plan_season`
- **PR Review & Merge Agent MCP (`/mcp/pr-review`) tools:**
  - **Discovery:** `list_open_prs`, `get_pr_details`, `get_pr_diff`, `get_pr_commits`, `get_pr_reviews`
  - **Analysis & review:** `analyze_pr_changes`, `check_pr_quality`, `check_pr_security`, `check_pr_tests`, `generate_pr_review`, `submit_pr_review`
  - **Eligibility & decision:** `check_merge_conflicts`, `check_branch_protection`, `check_merge_eligibility`, `evaluate_merge_decision`
  - **Execution:** `merge_pull_request`, `request_pr_changes`, `add_pr_comment`, `close_pull_request`
  - **Policy & audit:** `get_merge_policy`, `update_merge_policy`, `get_pending_merge_approvals`, `get_merge_agent_activity`
  - **Prompt:** `review_pr`
- `docs/mcp-setup.md` covers `claude mcp add --transport http gitadvent <url> --header "Authorization: Bearer …"` and how to set up a recurring Claude Code task.

## apps/extension (Dev A) — WXT
```
entrypoints/background.ts      auth (chrome.identity.launchWebAuthFlow → api exchange), API client, cache,
                               chrome.alarms poll, message router, sidePanel.setOptions per github.com tab
entrypoints/popup/             compact mode: today's 3 challenges, my stars + streak, "Open Pro mode"
                               (chrome.sidePanel.open from the click gesture)
entrypoints/sidepanel/         Pro mode tabs: Today · Season issues · Calendar · Leaderboard · Me · Manage (maintainers)
src/views/onboarding.tsx       after sign-in, while no season is joined: join with an invite code, or create
                               (maintainers → Manage's create form; others → GitHub App install)
entrypoints/github.content.ts  annotates issue lists and issue pages; shadow-DOM badges + countdown
src/messaging/protocol.ts      typed messages: navigate(url), focusIssue(n), refresh(), stateChanged
src/github/selectors.ts        ALL GitHub DOM selectors in one file (GitHub changes its markup)
src/hooks/                     useSession, useToday, useClaim, useLeaderboard, useSchedule …
```
- **Highlight states** (token colors): today-available, backlog-available, claimed-by-other with a countdown, claimed-by-me with a countdown, and pr-open. The content script re-runs on `wxt:locationchange` and through a MutationObserver, because GitHub navigates without full page loads.
- **Panel → page:** a click in the side panel sends `navigate` or `focusIssue` to the background. The background calls `chrome.tabs.update` or messages the content script, which scrolls to the issue and pulses its highlight. After a claim, `stateChanged` reaches every github.com tab so their highlights update.

## GitHub App (set up on day 0, by Dev A)
- **Permissions:** Issues R/W, Pull requests R/W, Contents R/W (for future auto-merge), Metadata R, Members R.
- **Events:** pull_request, issues, installation, installation_repositories.
- **OAuth callback:** `https://<ext-id>.chromiumapp.org/`. Pin the extension ID with a `key` in the manifest so the callback stays stable.
- **Local webhooks:** use smee.io during development.
- Keep the manifest in `docs/github-app.md`.

## Build schedule
**Day 0, today Dec 9**
- **Dev A:**
  - Scaffold the monorepo, `shared` types and zod schemas, and fixtures.
  - Create the GitHub App and the Supabase project.
  - Build the extension skeleton (popup, side panel, content script) in mock mode.
- **Designer:**
  - Apply migration v1 from the table above, plus `seed.sql` with a demo org and season.
  - Set up the Ladle stories scaffold.
- **Dev B:**
  - Deploy an MCP skeleton with `get_seasons`.
  - Write the `scheduling/` service.

**Day 1, Dec 10**
- **Dev A:**
  - Auth flow.
  - Claim, renew and release, including comments.
  - Webhook to stars.
  - Content-script highlights and countdown.
  - Today and Me tabs, with a basic UI.
- **Dev B:**
  - All scheduling tools working end-to-end against real repos.
  - The `plan_season` prompt.
  - Test with Claude Code.
- **Designers:** redesign `packages/ui` against fixtures, using Dev A's components as the starting point.

**Day 2, Dec 11 (demo night)**
- **Morning:**
  - Leaderboard, calendar and streak.
  - Manage tab (schedule table with edit and reschedule, MCP key).
  - Sweep cron.
- **Afternoon:**
  - Merge the redesign.
  - Run the demo script twice.
- **Cut list if behind** (in this order):
  - Calendar view.
  - Manage tab editing (keep MCP-only).
  - Renewal for season issues (daily only).
  - Custom comment text.

## Verification
- **Unit tests:** `pnpm test` runs vitest on `packages/shared/rules`: star award, expiry and renewal, streak across IST midnight, closing-keyword parsing, unlock_at computation.
- **Webhook tests:** recorded GitHub payloads in `apps/api/test/fixtures/` are replayed against the handler on a local Supabase (`supabase start`). Check that stars are idempotent across duplicate deliveries.
- **MCP:** run `npx @modelcontextprotocol/inspector` against the deployed `/mcp`, then let a real Claude Code session schedule a demo season.
- **Extension:** load it unpacked and walk the checklist: login, popup, Pro mode resizing GitHub, highlight colors, countdown ticking, claim posts the comment, a second account can't claim the same issue, release frees it.
- **End-to-end demo script** (`docs/demo.md`):
  1. The agent schedules issues, with one set to unlock in 2 minutes.
  2. The issue unlocks live.
  3. A member claims it and the comment appears on GitHub.
  4. The member opens a PR with "Closes #N" and a green, yellow or red star appears.
  5. The maintainer merges it and a purple star appears.
  6. The leaderboard and streak update.

## Defaults I chose (change any during review)
- Season issues are their own "Season" track with no E/M/H, which matches the separate star colors.
- The leaderboard counts stars without weights, with one tab per track plus Overall.
- A missed renewal, or reaching the max, frees the issue automatically.
- A member can hold 1 active daily claim and 1 active season claim.
- If a PR is closed without merging, the PR star is kept and the issue reopens.
- The MCP server lists candidate issues itself, so maintainers don't need the GitHub MCP.
