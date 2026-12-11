/**
 * Realistic sample data for Ladle stories (designers) and the extension's
 * mock mode (VITE_MOCK=1). Times are relative to `now` so countdowns tick.
 * Not used by the API or MCP server.
 */
import { DEFAULT_SEASON_DEFAULTS, DEFAULT_TIMEZONE } from "./constants";
import type {
  CalendarResponse,
  ChallengeView,
  ClaimView,
  LeaderboardResponse,
  ManagedSeason,
  MeResponse,
  Member,
  ScheduleResponse,
  Season,
  Star,
  TodayResponse,
} from "./api";
import { addDays, HOUR, localDate } from "./rules/time";
import { seasonDayAt, unlockAtForDay } from "./rules/unlock";

const iso = (d: Date) => d.toISOString();

export function makeFixtures(now: Date = new Date()) {
  const today = localDate(now, DEFAULT_TIMEZONE);
  const season: Season = {
    id: "season-1",
    orgLogin: "vit-chapter",
    name: "Winter Season 2026",
    startsOn: addDays(today, -3), // we're on day 4 (or 3 before today's unlock)
    lengthDays: 10,
    unlockTime: "00:00",
    timezone: DEFAULT_TIMEZONE,
    status: "active",
    defaults: structuredClone(DEFAULT_SEASON_DEFAULTS) as Season["defaults"],
  };
  /** The maintainer's view of the same season (Manage tab), with its invite code. */
  const managedSeason: ManagedSeason = { ...season, inviteCode: "XMAS-STAR" };
  const dayNumber = seasonDayAt(season, now) ?? 1;
  const unlock = (day: number) => iso(unlockAtForDay(season, day));

  const members: Member[] = [
    { id: "m-1", login: "ananya-dev", avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4" },
    { id: "m-2", login: "rohit-codes", avatarUrl: "https://avatars.githubusercontent.com/u/2?v=4" },
    { id: "m-3", login: "meera-k", avatarUrl: "https://avatars.githubusercontent.com/u/3?v=4" },
    { id: "m-4", login: "arjun-s", avatarUrl: "https://avatars.githubusercontent.com/u/4?v=4" },
  ];
  const [me, rohit, meera] = members as [Member, Member, Member, Member];

  const claim = (id: string, member: Member, hoursAgo: number, expiresInHours: number | null, extra?: Partial<ClaimView>): ClaimView => ({
    id,
    member,
    status: expiresInHours === null ? "pr_linked" : "active",
    claimedAt: iso(new Date(now.getTime() - hoursAgo * HOUR)),
    expiresAt: expiresInHours === null ? null : iso(new Date(now.getTime() + expiresInHours * HOUR)),
    maxExpiresAt: null,
    lastRenewedAt: iso(new Date(now.getTime() - hoursAgo * HOUR)),
    prNumber: null,
    ...extra,
  });

  let n = 0;
  const challenge = (c: Partial<ChallengeView> & Pick<ChallengeView, "title" | "type">): ChallengeView => {
    n++;
    return {
      id: `ch-${n}`,
      seasonId: season.id,
      repo: "vit-chapter/campus-app",
      issueNumber: 40 + n,
      url: `https://github.com/vit-chapter/campus-app/issues/${40 + n}`,
      difficulty: null,
      dayNumber: null,
      unlockAt: unlock(1),
      claimDurationMinutes: null,
      maxClaimDays: null,
      autoMerge: false,
      status: "open",
      claim: null,
      ...c,
    };
  };

  const todayChallenges: ChallengeView[] = [
    challenge({ title: "Fix typo in onboarding screen copy", type: "daily", difficulty: "easy", dayNumber, unlockAt: unlock(dayNumber), claimDurationMinutes: 180, autoMerge: true }),
    challenge({
      title: "Add dark mode toggle to settings page",
      type: "daily",
      difficulty: "medium",
      dayNumber,
      unlockAt: unlock(dayNumber),
      claimDurationMinutes: 360,
      claim: claim("cl-1", rohit, 1, 4.25),
    }),
    challenge({ title: "Cache timetable API responses offline", type: "daily", difficulty: "hard", dayNumber, unlockAt: unlock(dayNumber), claimDurationMinutes: 720 }),
  ];

  const backlog: ChallengeView[] = [
    challenge({ title: "Broken link in README contributing section", type: "daily", difficulty: "easy", dayNumber: Math.max(1, dayNumber - 1), unlockAt: unlock(Math.max(1, dayNumber - 1)) }),
    challenge({
      title: "Paginate the events list",
      type: "daily",
      difficulty: "medium",
      dayNumber: Math.max(1, dayNumber - 2),
      unlockAt: unlock(Math.max(1, dayNumber - 2)),
      status: "pr_open",
      claim: claim("cl-2", meera, 20, null, { prNumber: 57 }),
    }),
  ];

  const seasonIssues: ChallengeView[] = [
    challenge({
      title: "Notifications service for club announcements",
      type: "season",
      maxClaimDays: 3,
      claim: claim("cl-3", me, 30, 17.5, {
        maxExpiresAt: iso(new Date(now.getTime() + 42 * HOUR)),
        lastRenewedAt: iso(new Date(now.getTime() - 6.5 * HOUR)),
      }),
    }),
    challenge({ title: "Migrate auth to GitHub OAuth", type: "season", maxClaimDays: 3 }),
  ];

  const stars: Star[] = [
    { id: "s-1", challengeId: "ch-x1", kind: "pr", track: "easy", earnedAt: iso(new Date(now.getTime() - 50 * HOUR)), earnedOn: addDays(today, -2) },
    { id: "s-2", challengeId: "ch-x1", kind: "merge", track: "easy", earnedAt: iso(new Date(now.getTime() - 40 * HOUR)), earnedOn: addDays(today, -2) },
    { id: "s-3", challengeId: "ch-x2", kind: "pr", track: "medium", earnedAt: iso(new Date(now.getTime() - 26 * HOUR)), earnedOn: addDays(today, -1) },
    { id: "s-4", challengeId: "ch-x3", kind: "pr", track: "season", earnedAt: iso(new Date(now.getTime() - 2 * HOUR)), earnedOn: today },
  ];

  const todayResponse: TodayResponse = { season, dayNumber, today: todayChallenges, backlog, seasonIssues };

  const me_: MeResponse = {
    member: me,
    stars,
    streak: { current: 3, best: 3 },
    activeClaims: seasonIssues.filter((c) => c.claim?.member.id === me.id),
    joinedSeasons: [season],
    orgs: ["vit-chapter"],
    maintainerOf: ["vit-chapter"],
  };

  const leaderboard: LeaderboardResponse = {
    track: "overall",
    rows: [
      { rank: 1, member: rohit, stars: 9, lastStarAt: iso(new Date(now.getTime() - 3 * HOUR)), streak: 4 },
      { rank: 2, member: me, stars: 4, lastStarAt: iso(new Date(now.getTime() - 2 * HOUR)), streak: 3 },
      { rank: 3, member: meera, stars: 4, lastStarAt: iso(new Date(now.getTime() - 1 * HOUR)), streak: 1 },
      { rank: 4, member: members[3]!, stars: 1, lastStarAt: iso(new Date(now.getTime() - 70 * HOUR)), streak: 0 },
    ],
  };

  const calendar: CalendarResponse = {
    season,
    days: Array.from({ length: season.lengthDays }, (_, i) => {
      const day = i + 1;
      const unlockAt = unlockAtForDay(season, day);
      return {
        dayNumber: day,
        date: addDays(season.startsOn, i),
        unlockAt: iso(unlockAt),
        unlocked: unlockAt <= now,
        slots: (["easy", "medium", "hard"] as const).map((difficulty) => ({
          challengeId: `cal-${day}-${difficulty}`,
          difficulty,
          myStars:
            day === 1 && difficulty === "easy" ? (["pr", "merge"] as const).slice()
            : day === 2 && difficulty === "medium" ? (["pr"] as const).slice()
            : [],
        })),
      };
    }),
  };

  const hidden = challenge({
    title: "Write unit tests for the attendance module",
    type: "daily",
    difficulty: "medium",
    dayNumber: dayNumber + 1,
    unlockAt: unlock(dayNumber + 1),
  });
  const schedule: ScheduleResponse = {
    season: managedSeason,
    challenges: [...backlog, ...todayChallenges, hidden, ...seasonIssues],
  };

  return { now, season, managedSeason, members, me, today: todayResponse, meResponse: me_, leaderboard, calendar, schedule };
}

export type Fixtures = ReturnType<typeof makeFixtures>;
