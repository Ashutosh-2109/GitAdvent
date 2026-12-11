-- GitAdvent: season invite codes (join a leaderboard with a code)
-- Contract: the alphabet and length match packages/shared/src/rules/invite-code.ts
-- (no look-alikes: 0/O/1/I/L). Codes are stored normalized ("K7MQ2XRA") and
-- shown as "K7MQ-2XRA". Only members of a season can claim its issues and
-- appear on its leaderboard.
-- Security: RLS enabled with no policies; only service_role reads/writes.

-- ---------- code generator ----------
-- Used for the backfill and as the column default, so inserts that don't set
-- a code (older API builds, the demo seed) still work. The API generates
-- codes itself with the shared rule.

create or replace function public.gen_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..8 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.seasons s where s.invite_code = code);
  end loop;
  return code;
end;
$$;

revoke all on function public.gen_invite_code() from public, anon, authenticated;
grant execute on function public.gen_invite_code() to service_role;

-- ---------- seasons.invite_code ----------

alter table public.seasons add column invite_code text;

update public.seasons set invite_code = public.gen_invite_code() where invite_code is null;

alter table public.seasons
  alter column invite_code set default public.gen_invite_code(),
  alter column invite_code set not null,
  add constraint seasons_invite_code_key unique (invite_code),
  add constraint seasons_invite_code_format check (invite_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$');

-- ---------- season_members ----------

create table public.season_members (
  season_id uuid not null references public.seasons(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (season_id, member_id)
);

create index season_members_member_idx on public.season_members (member_id);

alter table public.season_members enable row level security;
grant select, insert, update, delete on public.season_members to service_role;

-- ---------- backfill ----------
-- Everyone who already played a season (a claim or a star), plus the org's
-- maintainers (who join automatically when a season is created).

insert into public.season_members (season_id, member_id, joined_at)
select ch.season_id, cl.member_id, min(cl.claimed_at)
from public.claims cl
join public.challenges ch on ch.id = cl.challenge_id
group by ch.season_id, cl.member_id
on conflict (season_id, member_id) do nothing;

insert into public.season_members (season_id, member_id, joined_at)
select st.season_id, st.member_id, min(st.earned_at)
from public.stars st
group by st.season_id, st.member_id
on conflict (season_id, member_id) do nothing;

insert into public.season_members (season_id, member_id)
select s.id, r.member_id
from public.seasons s
join public.org_roles r on r.org_id = s.org_id and r.role = 'maintainer'
on conflict (season_id, member_id) do nothing;
