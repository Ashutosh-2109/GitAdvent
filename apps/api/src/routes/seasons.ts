/**
 * Seasons for members: POST /seasons/join (invite code), and the reads
 * GET /seasons/:id/leaderboard?track= (members only) and GET /seasons/:id/calendar.
 */
import type { Context } from "hono";
import { db } from "@gitadvent/core";
import {
  CalendarResponse,
  JoinSeasonRequest,
  JoinSeasonResponse,
  LeaderboardResponse,
  LeaderboardTrack,
  addDays,
  computeStreak,
  isUnlocked,
  isValidInviteCode,
  localDate,
  rankRows,
  unlockAtForDay,
  type Difficulty,
  type StarKind,
} from "@gitadvent/shared";
import { PG_UNIQUE_VIOLATION, SEASON_SELECT, loadSeason, maybe, must, toMember, toSeason } from "../data";
import { fail, type AuthEnv } from "../http";

async function requireSeason(c: Context<AuthEnv>) {
  const season = await loadSeason(c.req.param("id"));
  if (!season) fail("not_found", "Season not found");
  return season;
}

const INVALID_CODE = "No season has that invite code. Check it with your maintainer";

/** Joins the season with this invite code. Idempotent; drafts can be joined early, ended seasons can't. */
export async function join(c: Context<AuthEnv>) {
  const { memberId } = c.get("session");
  const body = JoinSeasonRequest.safeParse(await c.req.json().catch(() => null));
  if (!body.success) fail("validation", body.error.issues[0]?.message ?? "Enter an invite code");
  const code = body.data.code;
  if (!isValidInviteCode(code)) fail("invalid_code", INVALID_CODE);

  const row = maybe(await db().from("seasons").select(SEASON_SELECT).eq("invite_code", code).maybeSingle(), "load season by code");
  if (!row) fail("invalid_code", INVALID_CODE);
  const season = toSeason(row);
  if (season.status === "ended") fail("season_ended", `${season.name} has ended, so it can't be joined any more`);

  const existing = maybe(
    await db().from("season_members").select("season_id").eq("season_id", season.id).eq("member_id", memberId).maybeSingle(),
    "load membership",
  );
  let alreadyMember = !!existing;
  if (!existing) {
    const inserted = await db().from("season_members").insert({ season_id: season.id, member_id: memberId });
    // A double-click races itself: the second insert hits the primary key, which still means "joined".
    if (inserted.error?.code === PG_UNIQUE_VIOLATION) alreadyMember = true;
    else if (inserted.error) throw new Error(`join season: ${inserted.error.message}`);
  }
  return c.json(JoinSeasonResponse.parse({ season, alreadyMember }));
}

export async function leaderboard(c: Context<AuthEnv>) {
  const track = LeaderboardTrack.safeParse(c.req.query("track") ?? "overall");
  if (!track.success) fail("validation", "Unknown leaderboard track");
  const season = await requireSeason(c);
  const now = new Date();

  // Only members rank (stars need a claim, which needs membership; this keeps it true if that ever changes).
  const [boardRes, membersRes] = await Promise.all([
    db().from("leaderboard").select("*").eq("season_id", season.id).eq("track", track.data),
    db().from("season_members").select("member_id").eq("season_id", season.id),
  ]);
  const joined = new Set(must(membersRes, "load season members").map((m) => m.member_id));
  const rows = must(boardRes, "load leaderboard").filter((r) => r.member_id && joined.has(r.member_id));
  const memberIds = rows.map((r) => r.member_id!);

  const members = memberIds.length
    ? must(await db().from("members").select("id, login, avatar_url").in("id", memberIds), "load members")
    : [];
  const memberById = new Map(members.map((m) => [m.id, m]));

  // Streaks count stars on any track this season, in the season's timezone.
  const stars = memberIds.length
    ? must(await db().from("stars").select("member_id, earned_on").eq("season_id", season.id).in("member_id", memberIds), "load stars")
    : [];
  const today = localDate(now, season.timezone);
  const streak = (memberId: string) =>
    computeStreak(
      stars.filter((s) => s.member_id === memberId).map((s) => s.earned_on),
      today,
    ).current;

  const ranked = rankRows(
    rows.flatMap((r) => {
      const m = memberById.get(r.member_id!);
      if (!m) return [];
      return [{ member: toMember(m), stars: r.star_count ?? 0, lastStarAt: r.last_star_at, streak: streak(m.id) }];
    }),
  );
  return c.json(LeaderboardResponse.parse({ track: track.data, rows: ranked }));
}

const DIFFICULTY_ORDER: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

export async function calendar(c: Context<AuthEnv>) {
  const { memberId } = c.get("session");
  const season = await requireSeason(c);
  const now = new Date();

  // Only unlocked challenges: hidden ones are never returned to members.
  const challenges = must(
    await db()
      .from("challenges")
      .select("id, day_number, difficulty")
      .eq("season_id", season.id)
      .eq("type", "daily")
      .lte("unlock_at", now.toISOString()),
    "load challenges",
  );
  const myStars = must(
    await db().from("stars").select("challenge_id, kind").eq("season_id", season.id).eq("member_id", memberId),
    "load my stars",
  );
  const starsByChallenge = new Map<string, StarKind[]>();
  for (const s of myStars) starsByChallenge.set(s.challenge_id, [...(starsByChallenge.get(s.challenge_id) ?? []), s.kind]);

  const days = Array.from({ length: season.lengthDays }, (_, i) => {
    const dayNumber = i + 1;
    const unlockAt = unlockAtForDay(season, dayNumber);
    return {
      dayNumber,
      date: addDays(season.startsOn, i),
      unlockAt: unlockAt.toISOString(),
      unlocked: isUnlocked({ unlockAt }, now),
      slots: challenges
        .filter((ch) => ch.day_number === dayNumber && ch.difficulty)
        .sort((a, b) => DIFFICULTY_ORDER[a.difficulty!] - DIFFICULTY_ORDER[b.difficulty!])
        .map((ch) => ({ challengeId: ch.id, difficulty: ch.difficulty!, myStars: starsByChallenge.get(ch.id) ?? [] })),
    };
  });

  return c.json(CalendarResponse.parse({ season, days }));
}
