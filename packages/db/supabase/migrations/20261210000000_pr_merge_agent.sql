-- GitAdvent PR Review & Merge Agent schema extension
-- Stores maintainer merge policies, pending maintainer approvals, and audit activity.
-- Security: RLS enabled with no policies; only service_role reads/writes.

create type public.merge_mode as enum ('approval_required', 'autonomous');
create type public.merge_approval_status as enum ('pending', 'approved', 'rejected', 'expired');

create table public.merge_policies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  repo_id uuid references public.repos(id) on delete cascade,
  merge_mode public.merge_mode not null default 'approval_required',
  allowed_merge_methods text[] not null default array['squash', 'merge', 'rebase']::text[],
  required_ci_checks text[] not null default array[]::text[],
  require_linked_issue boolean not null default true,
  require_human_review boolean not null default true,
  high_risk_requires_review boolean not null default true,
  allow_close_pr boolean not null default false,
  allowed_repositories text[] not null default array[]::text[],
  max_changed_files integer check (max_changed_files is null or max_changed_files > 0),
  max_diff_size integer check (max_diff_size is null or max_diff_size > 0),
  policy_version integer not null default 1 check (policy_version > 0),
  updated_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index merge_policies_org_default_uidx
  on public.merge_policies (org_id)
  where repo_id is null;

create unique index merge_policies_org_repo_uidx
  on public.merge_policies (org_id, repo_id)
  where repo_id is not null;

create table public.merge_approvals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  repo_id uuid not null references public.repos(id) on delete cascade,
  pr_number integer not null check (pr_number > 0),
  head_sha text not null,
  status public.merge_approval_status not null default 'pending',
  review_summary text not null default '',
  recommendation text,
  blockers jsonb not null default '[]'::jsonb,
  pr_url text not null default '',
  requested_by text not null default 'pr-review-agent',
  approved_by uuid references public.members(id) on delete set null,
  decision_note text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (repo_id, pr_number, head_sha)
);

create index merge_approvals_org_status_idx
  on public.merge_approvals (org_id, status, created_at desc);

create table public.merge_agent_activity (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  repo_id uuid references public.repos(id) on delete set null,
  repo_full_name text,
  pr_number integer,
  head_sha text,
  actor text not null,
  action text not null,
  decision text,
  outcome text not null check (outcome in ('success', 'blocked', 'failed', 'pending_approval')),
  policy_version integer,
  approval_id uuid references public.merge_approvals(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index merge_agent_activity_org_created_idx
  on public.merge_agent_activity (org_id, created_at desc);

create index merge_agent_activity_org_pr_idx
  on public.merge_agent_activity (org_id, repo_full_name, pr_number);

alter table public.merge_policies enable row level security;
alter table public.merge_approvals enable row level security;
alter table public.merge_agent_activity enable row level security;

grant select, insert, update, delete on public.merge_policies to service_role;
grant select, insert, update, delete on public.merge_approvals to service_role;
grant select, insert, update, delete on public.merge_agent_activity to service_role;
