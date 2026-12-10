# apps/mcp: GitAdvent MCP servers (Dev B)

Hosted Streamable HTTP MCP servers for maintainers' AI agents:
1. **Issue Maintainer MCP** at `/mcp` (alias `/mcp/maintainer`)
2. **PR Review & Merge Agent MCP** at `/mcp/pr-review`

## Stack

- `@modelcontextprotocol/sdk` with **Streamable HTTP** (`WebStandardStreamableHTTPServerTransport`, stateless mode), deployable on Vercel (`src/index.ts`) and locally on port `8788` (`pnpm dev:mcp`).
- Auth is `Authorization: Bearer <api key>` → SHA-256 hash (`hashApiKey` in `@gitadvent/core`) → lookup in `api_keys` (`revoked_at is null`), updating `last_used_at` and scoping every tool to the owning `org_id`. Maintainers generate keys in the extension's Manage tab (`POST /orgs/:org/api-keys` in `apps/api`) or via `pnpm --filter @gitadvent/mcp create-key <org-login>`.
- All DB and GitHub access goes through `@gitadvent/core` (`packages/core/src/scheduling/` and `packages/core/src/merge-policy/`).

## 1. Issue Maintainer MCP (`/mcp`)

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

Prompt: `plan_season(season_id)`. Holds the difficulty rubric and step-by-step scheduling guidance.

---

## 2. PR Review & Merge Agent MCP (`/mcp/pr-review`)

### PR discovery
| tool | does |
|---|---|
| `list_open_prs` | Lists open pull requests in an authorized repository, with filters and pagination |
| `get_pr_details` | Retrieves PR metadata, author, branches, linked issues, state, and URL |
| `get_pr_diff` | Retrieves changed files and bounded diffs for a pull request |
| `get_pr_commits` | Retrieves commits associated with a pull request |
| `get_pr_reviews` | Retrieves reviews/comments, separating human approvals from AI/bot reviews |

### PR analysis & review
| tool | does |
|---|---|
| `analyze_pr_changes` | Analyzes changed files for potential bugs, regressions, and sensitive edits |
| `check_pr_quality` | Evaluates maintainability, test presence, and debug-log hygiene |
| `check_pr_security` | Scans diff additions for secrets, dangerous sinks, or sensitive files |
| `check_pr_tests` | Retrieves live GitHub Check Runs and commit statuses |
| `generate_pr_review` | Produces a structured review report with recommendation |
| `submit_pr_review` | Submits an AI-attributed GitHub review |

### Merge eligibility & decision
| tool | does |
|---|---|
| `check_merge_conflicts` | Checks GitHub mergeability/conflicts with the target branch |
| `check_branch_protection` | Retrieves branch protection and rulesets (fails closed on uncertainty) |
| `check_merge_eligibility` | Combines PR state, CI, conflicts, reviews, linked issue, and merge policy |
| `evaluate_merge_decision` | Applies policy and returns `merge`, `hold`, or `escalate_to_maintainer` |

### PR merge execution
| tool | does |
|---|---|
| `merge_pull_request` | Rechecks head SHA, protections, CI, and policy/approvals before merging |
| `request_pr_changes` | Submits an AI-attributed `REQUEST_CHANGES` review |
| `add_pr_comment` | Posts an idempotent comment explaining findings or next steps |
| `close_pull_request` | Closes a PR only when allowed by policy or verified maintainer |

### Configuration & monitoring
| tool | does |
|---|---|
| `get_merge_policy` | Retrieves org default or repo-specific merge mode and policy rules |
| `update_merge_policy` | Updates merge policy with maintainer authorization checks and version bump |
| `get_pending_merge_approvals` | Lists PRs awaiting maintainer approval |
| `get_merge_agent_activity` | Reads the PR agent's audit trail from `merge_agent_activity` |

Prompt: `review_pr(repo, pr_number)`.

---

## Testing

```bash
pnpm --filter @gitadvent/mcp create-key <org-login>
pnpm dev:mcp
npx @modelcontextprotocol/inspector     # http://localhost:8788/mcp or http://localhost:8788/mcp/pr-review
claude mcp add --transport http gitadvent https://<deploy>/mcp --header "Authorization: Bearer <key>"
claude mcp add --transport http gitadvent-pr https://<deploy>/mcp/pr-review --header "Authorization: Bearer <key>"
```
