# apps/mcp: GitAdvent Issue Maintainer MCP server (Dev B)

This is the hosted MCP server that maintainers' AI agents connect to. It discovers org issues on GitHub, analyzes/classifies them, and schedules them into a GitAdvent season.

## Stack

- `@modelcontextprotocol/sdk` with **Streamable HTTP** (`WebStandardStreamableHTTPServerTransport`, stateless mode) at `/mcp`, deployable on Vercel (`src/index.ts`) and locally on `http://localhost:8788/mcp` (`pnpm dev:mcp`).
- Auth is `Authorization: Bearer <api key>` → SHA-256 hash (`hashApiKey` in `@gitadvent/core`) → lookup in `api_keys` (`revoked_at is null`), updating `last_used_at` and scoping every tool to the owning `org_id`. Maintainers generate keys in the extension's Manage tab (`POST /orgs/:org/api-keys` in `apps/api`) or via `pnpm --filter @gitadvent/mcp create-key <org-login>`.
- All DB and GitHub access goes through `@gitadvent/core` (`packages/core/src/scheduling/`).

## Tools

### GitHub discovery
| tool | does |
|---|---|
| `list_org_repos` | Lists repositories accessible to the org's GitHub App installation |
| `list_open_issues` | Lists open issues in a repo (excluding pull requests), with filters and pagination |
| `get_issue_details` | Retrieves full details and paginated comments of a specific GitHub issue |
| `get_repository_info` | Retrieves repository metadata needed for discovery and scheduling |
| `get_issue_activity` | Retrieves recent issue events and comments |

### Issue analysis & quality
| tool | does |
|---|---|
| `analyze_issue` | Assesses complexity, dependencies, required skills, and estimated effort |
| `classify_issue` | Assigns `easy`, `medium`, or `hard` using the GitAdvent rubric |
| `generate_issue_summary` | Creates a beginner-friendly summary without inventing unstated criteria |
| `validate_issue_quality` | Checks whether an issue is clear and actionable enough to schedule |

### Scheduling & season management
| tool | does |
|---|---|
| `get_seasons` | Lists the org's seasons (`id`, `name`, `starts_on`, `length_days`, `status`, `defaults`) |
| `create_season` | Creates a GitAdvent season (`7–14` days, unlock time, timezone, defaults) |
| `schedule_issue` | Adds one open GitHub issue to a season's challenge calendar |
| `bulk_schedule_issues` | Validates and schedules multiple issues (`dry_run` defaults to `true`) |
| `get_scheduled_issues` | Lists challenges already planned for a season (including hidden days) |
| `update_schedule` | Updates an existing scheduled challenge |
| `remove_scheduled_issue` | Removes an unpublished challenge or cancels a published one if unclaimed/no stars |

### Monitoring & maintenance
| tool | does |
|---|---|
| `get_season_status` | Returns overall season progress, counts by status/difficulty, claims, and stars |
| `get_unclaimed_issues` | Finds unlocked open challenges with no active claim |
| `get_expired_claims` | Read-only list of active claims past their reservation expiry |
| `check_issue_status` | Checks live GitHub state of a scheduled issue |
| `reschedule_conflicts` | Detects duplicate/invalid/closed conflicts and suggests or applies fixes |

Prompt: `plan_season(season_id)`. Holds the difficulty rubric and step-by-step scheduling guidance: 3 dailies per day (E/M/H), large features as season issues, `dry_run: true` preview before committing, and `auto_merge` only for low-risk changes.

## Auto-merge (being designed)

The hook is `packages/core/src/merge-policy/`. Its handlers are no-ops today, and the webhook handler already calls them.

## Testing

```bash
pnpm --filter @gitadvent/mcp create-key <org-login>
pnpm dev:mcp
npx @modelcontextprotocol/inspector     # point it at http://localhost:8788/mcp with Bearer key
claude mcp add --transport http gitadvent https://<deploy>/mcp --header "Authorization: Bearer <key>"
```
