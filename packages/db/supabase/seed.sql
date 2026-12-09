-- Demo seed data for local development (supabase db reset).
-- Mirrors packages/shared/src/fixtures.ts.

insert into public.orgs (id, github_org_id, login, installation_id)
values ('10000000-0000-0000-0000-000000000001', 900001, 'vit-chapter', 800001)
on conflict (github_org_id) do nothing;

insert into public.repos (id, org_id, github_repo_id, full_name, enabled)
values (
  '20000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  700001,
  'vit-chapter/campus-app',
  true
)
on conflict (github_repo_id) do nothing;

insert into public.members (id, github_user_id, login, avatar_url)
values
  ('30000000-0000-0000-0000-000000000001', 1, 'ananya-dev', 'https://avatars.githubusercontent.com/u/1?v=4'),
  ('30000000-0000-0000-0000-000000000002', 2, 'rohit-codes', 'https://avatars.githubusercontent.com/u/2?v=4'),
  ('30000000-0000-0000-0000-000000000003', 3, 'meera-k', 'https://avatars.githubusercontent.com/u/3?v=4'),
  ('30000000-0000-0000-0000-000000000004', 4, 'arjun-s', 'https://avatars.githubusercontent.com/u/4?v=4')
on conflict (github_user_id) do nothing;

insert into public.org_roles (org_id, member_id, role)
values
  ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'maintainer'),
  ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'member'),
  ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003', 'member'),
  ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000004', 'member')
on conflict (org_id, member_id) do nothing;

insert into public.seasons (id, org_id, name, starts_on, length_days, unlock_time, timezone, status)
values (
  '40000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  'Winter Season 2026',
  (now() at time zone 'Asia/Kolkata')::date - 3,
  10,
  '00:00',
  'Asia/Kolkata',
  'active'
)
on conflict (id) do nothing;

insert into public.challenges (
  id, season_id, repo_id, issue_number, issue_node_id, title, url,
  type, difficulty, day_number, unlock_at, claim_duration_minutes, max_claim_days,
  auto_merge, status, source, agent_rationale
)
values
  (
    '50000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    41, 'I_kwDO_41', 'Fix typo in onboarding screen copy',
    'https://github.com/vit-chapter/campus-app/issues/41',
    'daily', 'easy', 4, now() - interval '1 hour', 180, null, true, 'open', 'agent',
    'Small copy change suitable for day 4 easy slot'
  ),
  (
    '50000000-0000-0000-0000-000000000002',
    '40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    42, 'I_kwDO_42', 'Add dark mode toggle to settings page',
    'https://github.com/vit-chapter/campus-app/issues/42',
    'daily', 'medium', 4, now() - interval '1 hour', 360, null, false, 'open', 'agent',
    'UI state toggle with theme persistence'
  ),
  (
    '50000000-0000-0000-0000-000000000003',
    '40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    43, 'I_kwDO_43', 'Cache timetable API responses offline',
    'https://github.com/vit-chapter/campus-app/issues/43',
    'daily', 'hard', 4, now() - interval '1 hour', 720, null, false, 'open', 'agent',
    'Requires storage sync and stale-while-revalidate caching'
  ),
  (
    '50000000-0000-0000-0000-000000000004',
    '40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    44, 'I_kwDO_44', 'Broken link in README contributing section',
    'https://github.com/vit-chapter/campus-app/issues/44',
    'daily', 'easy', 3, now() - interval '1 day', 180, null, false, 'open', 'agent',
    'Backlog easy issue'
  ),
  (
    '50000000-0000-0000-0000-000000000005',
    '40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    45, 'I_kwDO_45', 'Paginate the events list',
    'https://github.com/vit-chapter/campus-app/issues/45',
    'daily', 'medium', 2, now() - interval '2 days', 360, null, false, 'pr_open', 'agent',
    'Backlog issue with open PR'
  ),
  (
    '50000000-0000-0000-0000-000000000006',
    '40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    46, 'I_kwDO_46', 'Notifications service for club announcements',
    'https://github.com/vit-chapter/campus-app/issues/46',
    'season', null, null, now() - interval '3 days', null, 3, false, 'open', 'agent',
    'Multi-day feature track'
  ),
  (
    '50000000-0000-0000-0000-000000000007',
    '40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000001',
    47, 'I_kwDO_47', 'Write unit tests for the attendance module',
    'https://github.com/vit-chapter/campus-app/issues/47',
    'daily', 'medium', 5, now() + interval '1 day', 360, null, false, 'open', 'agent',
    'Hidden future challenge'
  )
on conflict (season_id, repo_id, issue_number) do nothing;

insert into public.claims (id, challenge_id, member_id, status, claimed_at, expires_at, max_expires_at, last_renewed_at, pr_number)
values
  (
    '60000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000002',
    '30000000-0000-0000-0000-000000000002',
    'active',
    now() - interval '1 hour',
    now() + interval '4 hours 15 minutes',
    null,
    now() - interval '1 hour',
    null
  ),
  (
    '60000000-0000-0000-0000-000000000002',
    '50000000-0000-0000-0000-000000000005',
    '30000000-0000-0000-0000-000000000003',
    'pr_linked',
    now() - interval '20 hours',
    null,
    null,
    now() - interval '20 hours',
    57
  ),
  (
    '60000000-0000-0000-0000-000000000003',
    '50000000-0000-0000-0000-000000000006',
    '30000000-0000-0000-0000-000000000001',
    'active',
    now() - interval '30 hours',
    now() + interval '17 hours 30 minutes',
    now() + interval '42 hours',
    now() - interval '6 hours 30 minutes',
    null
  )
on conflict (id) do nothing;

insert into public.stars (member_id, season_id, challenge_id, kind, track, earned_at, earned_on)
values
  (
    '30000000-0000-0000-0000-000000000003',
    '40000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000005',
    'pr',
    'medium',
    now() - interval '2 hours',
    (now() at time zone 'Asia/Kolkata')::date
  )
on conflict (member_id, challenge_id, kind) do nothing;
