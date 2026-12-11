# Connecting a maintainer's agent to the GitAdvent MCP

The MCP servers in `apps/mcp` are served by the API deployment, so there's nothing extra to deploy:

| server | URL | what it does |
|---|---|---|
| Issue Maintainer | `https://gitadvent-api.vercel.app/mcp` | discover, classify and schedule issues into a season (`plan_season` prompt) |
| PR Review & Merge | `https://gitadvent-api.vercel.app/mcp/pr-review` | review PRs and merge them when policy allows (`review_pr` prompt) |

Both take `Authorization: Bearer <api key>`. A key belongs to one org, and every tool is scoped to that org. The full tool list is in [apps/mcp/README.md](../apps/mcp/README.md).

> `/mcp/pr-review` needs migration `20261210000000_pr_merge_agent.sql`. It is applied on the live Supabase (its tables were present on 10 Dec); for a fresh project run `npx supabase db push` from `packages/db`.

## 1. Create an API key

From the repo root, with the root `.env` filled in (it needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`):

```bash
pnpm --filter @gitadvent/mcp create-key <org-login>
# optional: record who asked for it
pnpm --filter @gitadvent/mcp create-key <org-login> --member <github-login>
```

The org must already exist in `orgs`, which happens when the GitHub App is installed on it. The key is printed **once**, and only its SHA-256 hash is stored. The `claude mcp add` lines the script prints point at `localhost:8788` for local dev; for the live servers, use the commands below.

Maintainers can also create a key from the extension's **Manage** tab (`POST /orgs/:org/api-keys`).

To revoke a key, set `revoked_at` on its `api_keys` row in Supabase.

## 2. Add the servers to Claude Code

```bash
claude mcp add --transport http gitadvent https://gitadvent-api.vercel.app/mcp \
  --header "Authorization: Bearer <api key>"

claude mcp add --transport http gitadvent-pr https://gitadvent-api.vercel.app/mcp/pr-review \
  --header "Authorization: Bearer <api key>"
```

Add `--scope user` to make them available in every project, not just the current one. Check them with `claude mcp list`, or with `/mcp` inside a session.

To check a key without Claude, list the tools over JSON-RPC:

```bash
curl -s https://gitadvent-api.vercel.app/mcp \
  -H "Authorization: Bearer <api key>" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

The server is stateless, so `tools/list` works without an `initialize` call first. A 401 with `Missing Authorization…` or `Invalid or revoked API key` comes from the MCP server, so the routing is fine and the key is the problem.

## 3. Plan a season

1. Find or create the season. Ask Claude to "list my GitAdvent seasons" (`get_seasons`), or to create one with `create_season`. Use `status: "active"` if it should go live right away. A draft can be started later from the extension's Manage tab (**Start season**) or with `PATCH /seasons/:id` `{"status":"active"}`. An org can have only one active season.

   The `create_season` result includes `invite_code` (e.g. `K7MQ-2XRA`). `get_seasons` lists each season's `invite_code` too. Seasons are private like Advent of Code leaderboards: members enter the code in the extension (**Join a leaderboard**), and only members can claim issues and appear on the leaderboard. The org's maintainers join automatically. To rotate a leaked code, use **Regenerate** in the Manage tab; the old code stops working and members stay in.
2. Run the planning prompt. In Claude Code, MCP prompts are slash commands:

   ```
   /mcp__gitadvent__plan_season <season_id>
   ```

   The prompt carries the Easy/Medium/Hard rubric and the workflow. Claude inspects what's already scheduled, finds and classifies candidate issues, previews with `bulk_schedule_issues` `dry_run: true`, and then **asks you to confirm** before committing with `dry_run: false`.

## 4. Make it recurring

A season unlocks 3 issues a day, so a daily run that fills upcoming empty slots and fixes conflicts keeps it healthy. Note that the `plan_season` workflow asks a human to confirm before committing. An unattended run should either stop at the dry run and report, or be told explicitly that it may commit.

### Option A: a scheduled Claude Code routine (cloud)

In a Claude Code session, run `/schedule` and describe the task, for example:

> Every day at 17:00 IST, run `/mcp__gitadvent__plan_season <season_id>`. Fill only empty upcoming days. Run `reschedule_conflicts` and fix anything it reports. Commit with `dry_run: false` only if the dry run shows no conflicts; otherwise stop and summarise what needs a maintainer.

The routine runs in the cloud, so the `gitadvent` MCP server has to be available to it: add it as a connector or in the routine's environment, with the same URL and `Authorization` header. 17:00 IST is an hour before the demo season's 18:00 unlock, which leaves time to fix a bad slot.

### Option B: headless Claude Code on your own machine (cron)

`claude -p` runs one non-interactive turn. Allow only the GitAdvent tools so it can run unattended:

```bash
# crontab -e   (11:30 UTC = 17:00 IST)
30 11 * * * cd ~/gitadvent-agent && claude -p "/mcp__gitadvent__plan_season <season_id>  Unattended run: fill only empty upcoming days, fix anything reschedule_conflicts reports, and commit with dry_run: false only if the dry run is clean. Otherwise stop and summarise." --allowedTools "mcp__gitadvent__*" >> plan-season.log 2>&1
```

The server must be registered for that directory (or with `--scope user`). Look at `plan-season.log` after the first run. If your Claude Code version doesn't expand MCP prompt slash commands in `-p` mode, replace the slash command with a plain instruction such as "Use the gitadvent MCP tools to plan season `<season_id>`: …".

### Monitoring

Useful read-only tools for a daily check: `get_season_status`, `get_unclaimed_issues`, `get_expired_claims`, `check_issue_status`. Expired claims don't need the agent: the API's `/cron/sweep` flips them and edits their GitHub comments every 15 minutes.
