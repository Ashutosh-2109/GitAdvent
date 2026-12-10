# packages/db: the database (Designer)

You own the Supabase schema. The API (Dev A) and the MCP server (Dev B) both read and write these tables, so **every change goes through a PR that both devs review**. The table is the contract.

## One-time setup

1. Install the Supabase CLI (`brew install supabase/tap/supabase`, or `npx supabase` to run it without installing). For local Supabase you also need Docker.
2. From this folder, run `npx supabase init`. That creates `supabase/`.
3. Link it to the team's project with `npx supabase link --project-ref <ref>`. Get the ref from the project URL.

## Making a change

```bash
npx supabase migration new <what_changed>     # creates supabase/migrations/<timestamp>_<what_changed>.sql
# write SQL in that file
npx supabase db reset                         # local: rebuild from all migrations + seed.sql
npx supabase db push                          # remote: apply new migrations to the shared project
pnpm db:types                                 # regenerate src/database.types.ts → commit it
```

Never edit a migration that has already been pushed. Add a new one instead.

## Schema v1 (from docs/architecture.md)

Use `uuid` primary keys (`id uuid primary key default gen_random_uuid()`) and `created_at timestamptz default now()` on every table. **Turn RLS on for every table and add no policies.** Only the server (service role) touches the DB.

| table | columns | rules |
|---|---|---|
| `orgs` | github_org_id bigint unique, login text, installation_id bigint | |
| `repos` | org_id → orgs, github_repo_id bigint unique, full_name text, enabled bool default true | |
| `members` | github_user_id bigint unique, login text, avatar_url text | |
| `github_tokens` | member_id → members **primary key**, access_token text, refresh_token text, expires_at timestamptz | secret, never returned by the API |
| `org_roles` | org_id, member_id, role (`maintainer` / `member`), checked_at | unique(org_id, member_id) |
| `seasons` | org_id, name, starts_on date, length_days int (check 7–14), unlock_time time, timezone text default `'Asia/Kolkata'`, status (`draft` / `active` / `ended`), defaults jsonb | |
| `challenges` | season_id, repo_id, issue_number int, issue_node_id text, title, url, type (`daily` / `season`), difficulty (`easy` / `medium` / `hard`, null for season), day_number int null, unlock_at timestamptz, claim_duration_minutes int null, max_claim_days int null, auto_merge bool default false, status (`open` / `pr_open` / `merged` / `closed`) default `open`, source (`agent` / `maintainer`), agent_rationale text | unique(season_id, repo_id, issue_number); index on (season_id, unlock_at) |
| `claims` | challenge_id, member_id, status (`active` / `pr_linked` / `released` / `expired` / `done`), claimed_at, expires_at null, max_expires_at null, last_renewed_at, comment_id bigint, pr_number int null, custom_comment text null | **partial unique index:** `create unique index one_live_claim on claims(challenge_id) where status in ('active','pr_linked');` |
| `pull_requests` | repo_id, number, author_member_id, challenge_id, claim_id, state, opened_at, merged_at | unique(repo_id, number) |
| `stars` | member_id, season_id, challenge_id, kind (`pr` / `merge`), track (`easy` / `medium` / `hard` / `season`), earned_at, earned_on date | unique(member_id, challenge_id, kind) |
| `api_keys` | org_id, created_by → members, key_hash text, prefix text, last_used_at, revoked_at | |
| `webhook_deliveries` | delivery_id text **primary key**, event text, received_at | |
| `merge_policies` | org_id, repo_id null, merge_mode (`approval_required` / `autonomous`), allowed_merge_methods, required_ci_checks, require_linked_issue, require_human_review, high_risk_requires_review, allow_close_pr, allowed_repositories, max_changed_files, max_diff_size, policy_version | partial unique indexes for org default (`repo_id is null`) and repo override |
| `merge_approvals` | org_id, repo_id, pr_number, head_sha, status (`pending` / `approved` / `rejected` / `expired`), review_summary, recommendation, blockers, approved_by, decided_at | unique(repo_id, pr_number, head_sha) |
| `merge_agent_activity` | org_id, repo_id, repo_full_name, pr_number, head_sha, actor, action, decision, outcome, policy_version, approval_id, details | audit log for PR Review & Merge Agent |

Also add a view, `leaderboard`, with one row per (season_id, track, member_id): `star_count` and `last_star_at`. Add an "overall" variant across tracks.

The enum values must match `packages/shared/src/domain.ts` exactly.

## Seed

`supabase/seed.sql` needs one demo org, a repo, 3–4 members, an active season that started 3 days ago, and a few challenges in different states. `packages/shared/src/fixtures.ts` has the same shapes to copy from.
