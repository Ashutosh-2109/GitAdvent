-- GitAdvent schema v1
-- Contract: enum values match packages/shared/src/domain.ts.
-- Security: RLS is enabled on every table with no policies; only the server
-- (service_role) reads and writes the database.

-- ---------- enums ----------

create type public.difficulty as enum ('easy', 'medium', 'hard');
create type public.challenge_type as enum ('daily', 'season');
create type public.track as enum ('easy', 'medium', 'hard', 'season');
create type public.star_kind as enum ('pr', 'merge');
create type public.challenge_status as enum ('open', 'pr_open', 'merged', 'closed');
create type public.claim_status as enum ('active', 'pr_linked', 'released', 'expired', 'done');
create type public.season_status as enum ('draft', 'active', 'ended');
create type public.org_role as enum ('maintainer', 'member');
create type public.challenge_source as enum ('agent', 'maintainer');

-- ---------- tables ----------

create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  github_org_id bigint unique not null,
  login text unique not null,
  installation_id bigint unique,
  created_at timestamptz not null default now()
);

create table public.repos (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  github_repo_id bigint unique not null,
  full_name text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create index repos_org_id_idx on public.repos (org_id);
create index repos_full_name_idx on public.repos (full_name);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  github_user_id bigint unique not null,
  login text not null,
  avatar_url text not null default '',
  created_at timestamptz not null default now()
);

create table public.github_tokens (
  member_id uuid primary key references public.members(id) on delete cascade,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.org_roles (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  role public.org_role not null,
  checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (org_id, member_id)
);

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  name text not null,
  starts_on date not null,
  length_days integer not null check (length_days between 7 and 14),
  unlock_time time not null,
  timezone text not null default 'Asia/Kolkata',
  status public.season_status not null default 'draft',
  defaults jsonb not null default '{"claimMinutes":{"easy":180,"medium":360,"hard":720},"maxClaimDays":3,"renewEveryHours":24}'::jsonb,
  created_at timestamptz not null default now()
);

create index seasons_org_status_idx on public.seasons (org_id, status);

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  repo_id uuid not null references public.repos(id) on delete cascade,
  issue_number integer not null check (issue_number > 0),
  issue_node_id text not null,
  title text not null,
  url text not null,
  type public.challenge_type not null,
  difficulty public.difficulty,
  day_number integer check (day_number is null or day_number between 1 and 14),
  unlock_at timestamptz not null,
  claim_duration_minutes integer check (claim_duration_minutes is null or claim_duration_minutes > 0),
  max_claim_days integer check (max_claim_days is null or max_claim_days > 0),
  auto_merge boolean not null default false,
  status public.challenge_status not null default 'open',
  source public.challenge_source not null default 'agent',
  agent_rationale text,
  created_at timestamptz not null default now(),
  unique (season_id, repo_id, issue_number),
  check (
    (type = 'daily' and difficulty is not null and day_number is not null)
    or (type = 'season' and day_number is null)
  )
);

create index challenges_season_unlock_idx on public.challenges (season_id, unlock_at);
create index challenges_repo_issue_idx on public.challenges (repo_id, issue_number);

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  status public.claim_status not null default 'active',
  claimed_at timestamptz not null default now(),
  expires_at timestamptz,
  max_expires_at timestamptz,
  last_renewed_at timestamptz not null default now(),
  comment_id bigint,
  pr_number integer,
  custom_comment text,
  created_at timestamptz not null default now()
);

create unique index one_live_claim
  on public.claims (challenge_id)
  where status in ('active', 'pr_linked');

create index claims_member_status_idx on public.claims (member_id, status);

create table public.pull_requests (
  id uuid primary key default gen_random_uuid(),
  repo_id uuid not null references public.repos(id) on delete cascade,
  number integer not null check (number > 0),
  author_member_id uuid references public.members(id) on delete set null,
  challenge_id uuid references public.challenges(id) on delete set null,
  claim_id uuid references public.claims(id) on delete set null,
  state text not null check (state in ('open', 'closed', 'merged')),
  opened_at timestamptz not null,
  merged_at timestamptz,
  created_at timestamptz not null default now(),
  unique (repo_id, number)
);

create table public.stars (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  kind public.star_kind not null,
  track public.track not null,
  earned_at timestamptz not null default now(),
  earned_on date not null,
  created_at timestamptz not null default now(),
  unique (member_id, challenge_id, kind)
);

create index stars_season_track_member_idx on public.stars (season_id, track, member_id);

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  created_by uuid not null references public.members(id) on delete cascade,
  key_hash text unique not null,
  prefix text not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.webhook_deliveries (
  delivery_id text primary key,
  event text not null,
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- ---------- views ----------

create or replace view public.leaderboard
with (security_invoker = true) as
select
  s.season_id,
  s.track::text as track,
  s.member_id,
  count(*)::integer as star_count,
  max(s.earned_at) as last_star_at
from public.stars s
group by s.season_id, s.track, s.member_id
union all
select
  s.season_id,
  'overall'::text as track,
  s.member_id,
  count(*)::integer as star_count,
  max(s.earned_at) as last_star_at
from public.stars s
group by s.season_id, s.member_id;

-- ---------- row level security (deny all by default; server uses service_role) ----------

alter table public.orgs enable row level security;
alter table public.repos enable row level security;
alter table public.members enable row level security;
alter table public.github_tokens enable row level security;
alter table public.org_roles enable row level security;
alter table public.seasons enable row level security;
alter table public.challenges enable row level security;
alter table public.claims enable row level security;
alter table public.pull_requests enable row level security;
alter table public.stars enable row level security;
alter table public.api_keys enable row level security;
alter table public.webhook_deliveries enable row level security;
