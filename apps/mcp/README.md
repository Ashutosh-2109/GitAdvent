# apps/mcp: GitAdvent MCP server (Dev B)

This is the hosted MCP server that maintainers' AI agents connect to. It schedules org issues into a season.

## Stack

- `@modelcontextprotocol/sdk` with the **Streamable HTTP** transport at `/mcp`, deployed on Vercel.
- Auth is `Authorization: Bearer <api key>`. Hash the key and look it up in `api_keys`; that gives you the org. Maintainers generate keys in the extension's Manage tab (`POST /orgs/:org/api-keys` in apps/api).
- All DB and GitHub access goes through `@gitadvent/core`. Put the scheduling logic in `packages/core/src/scheduling/` (yours). The Manage tab calls the same functions, so the agent and maintainers follow the same rules.
- Validate tool input with `ScheduleItem` / `ChallengePatch` from `@gitadvent/shared`. Don't redefine shapes.

## Tools

| tool | does |
|---|---|
| `get_seasons` | the org's seasons (id, dates, unlock time, defaults) |
| `list_candidate_issues(season_id, repo?, label?)` | open issues not yet scheduled, read via the GitHub App, so maintainers don't need GitHub's MCP |
| `get_issue(repo, number)` | full body and comments, for classification |
| `get_schedule(season_id)` | everything scheduled, including hidden days |
| `schedule_challenges(season_id, items[])` | batch upsert: type, difficulty, day, claim_duration_minutes, max_claim_days, auto_merge, rationale |
| `update_challenge(id, patch)` / `unschedule_challenge(id)` | |
| `get_season_progress(season_id)` | what's claimed, solved and stuck, so the agent can plan the next days |

Prompt: `plan_season(season_id)`. This holds the difficulty rubric and scheduling guidance: 3 dailies per day (E/M/H), large features as season issues, a sensible claim length per issue, and `auto_merge` only for low-risk changes.

## Auto-merge (being designed)

The hook is `packages/core/src/merge-policy/`. Its handlers are no-ops today, and the webhook handler already calls them.

## Testing

```bash
npx @modelcontextprotocol/inspector     # point it at http://localhost:<port>/mcp with a key
claude mcp add --transport http gitadvent https://<deploy>/mcp --header "Authorization: Bearer <key>"
```
