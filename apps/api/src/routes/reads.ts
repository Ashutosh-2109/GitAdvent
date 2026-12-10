/** Member reads: GET /me, GET /orgs/:org/today, GET /repos/:owner/:repo/challenges. */
import type { Context } from "hono";
import { db } from "@gitadvent/core";
import {
  DEFAULT_TIMEZONE,
  MeResponse,
  RepoChallengesResponse,
  TodayResponse,
  computeStreak,
  isClaimLive,
  localDate,
  seasonDayAt,
} from "@gitadvent/shared";
import {
  CHALLENGE_SELECT,
  LIVE_CLAIM_STATUSES,
  SEASON_SELECT,
  byDayThenDifficulty,
  challengeViews,
  likeExact,
  maybe,
  must,
  toMember,
  toSeason,
} from "../data";
import { fail, type AuthEnv } from "../http";
import { ORG_SELECT, syncOrgRoles } from "../roles";

export async function me(c: Context<AuthEnv>) {
  const { memberId } = c.get("session");
  const now = new Date();

  const member = maybe(
    await db().from("members").select("id, login, avatar_url").eq("id", memberId).maybeSingle(),
    "load member",
  );
  if (!member) fail("unauthenticated", "Account not found, sign in again");

  const stars = must(
    await db().from("stars").select("*").eq("member_id", memberId).order("earned_at"),
    "load stars",
  );

  const claims = must(
    await db().from("claims").select("challenge_id, status, expires_at").eq("member_id", memberId).in("status", LIVE_CLAIM_STATUSES),
    "load my claims",
  );
  const liveIds = claims.filter((cl) => isClaimLive({ status: cl.status, expiresAt: cl.expires_at }, now)).map((cl) => cl.challenge_id);
  const activeClaims = liveIds.length
    ? await challengeViews(must(await db().from("challenges").select(CHALLENGE_SELECT).in("id", liveIds), "load claimed challenges"), now)
    : [];

  // Orgs running a season are open to every signed-in member (issues are public).
  // Maintainers also see the installed orgs they maintain, so they can start a season.
  // Roles older than an hour are re-checked against GitHub here.
  const installed = must(await db().from("orgs").select(ORG_SELECT).not("installation_id", "is", null), "load orgs");
  const roles = await syncOrgRoles(memberId, installed, now);
  const seasonOrgs = must(await db().from("seasons").select("orgs!inner(login)").eq("status", "active"), "load active seasons");
  const maintainerOf = installed.filter((o) => roles.get(o.id) === "maintainer").map((o) => o.login);
  const orgs = [...new Set([...seasonOrgs.map((s) => s.orgs.login), ...maintainerOf])];

  return c.json(
    MeResponse.parse({
      member: toMember(member),
      stars: stars.map((s) => ({
        id: s.id,
        challengeId: s.challenge_id,
        kind: s.kind,
        track: s.track,
        earnedAt: s.earned_at,
        earnedOn: s.earned_on,
      })),
      streak: computeStreak(
        stars.map((s) => s.earned_on),
        localDate(now, DEFAULT_TIMEZONE),
      ),
      activeClaims,
      orgs,
      maintainerOf,
    }),
  );
}

export async function today(c: Context<AuthEnv>) {
  const now = new Date();
  const empty = { season: null, dayNumber: null, today: [], backlog: [], seasonIssues: [] };

  const org = maybe(
    await db().from("orgs").select("id").ilike("login", likeExact(c.req.param("org")!)).maybeSingle(),
    "load org",
  );
  if (!org) return c.json(TodayResponse.parse(empty));

  const seasonRow = maybe(
    await db()
      .from("seasons")
      .select(SEASON_SELECT)
      .eq("org_id", org.id)
      .eq("status", "active")
      .order("starts_on", { ascending: false })
      .limit(1)
      .maybeSingle(),
    "load season",
  );
  if (!seasonRow) return c.json(TodayResponse.parse(empty));
  const season = toSeason(seasonRow);
  const dayNumber = seasonDayAt(season, now);

  const rows = must(
    await db()
      .from("challenges")
      .select(CHALLENGE_SELECT)
      .eq("season_id", season.id)
      .lte("unlock_at", now.toISOString())
      .neq("status", "closed"),
    "load challenges",
  );
  const views = (await challengeViews(rows, now)).sort(byDayThenDifficulty);
  const daily = views.filter((v) => v.type === "daily");

  return c.json(
    TodayResponse.parse({
      season,
      dayNumber,
      today: daily.filter((v) => dayNumber !== null && v.dayNumber === dayNumber),
      backlog: daily.filter((v) => dayNumber === null || v.dayNumber !== dayNumber),
      seasonIssues: views.filter((v) => v.type === "season"),
    }),
  );
}

export async function repoChallenges(c: Context<AuthEnv>) {
  const now = new Date();
  const fullName = `${c.req.param("owner")}/${c.req.param("repo")}`;
  const empty = { challenges: [], todayDayNumber: null };

  const repo = maybe(
    await db().from("repos").select("id").ilike("full_name", likeExact(fullName)).eq("enabled", true).maybeSingle(),
    "load repo",
  );
  if (!repo) return c.json(RepoChallengesResponse.parse(empty));

  const rows = must(
    await db()
      .from("challenges")
      .select(`${CHALLENGE_SELECT}, seasons!inner(status)`)
      .eq("repo_id", repo.id)
      .eq("seasons.status", "active")
      .lte("unlock_at", now.toISOString()),
    "load repo challenges",
  );
  if (rows.length === 0) return c.json(RepoChallengesResponse.parse(empty));

  const seasonRow = must(await db().from("seasons").select(SEASON_SELECT).eq("id", rows[0]!.season_id).single(), "load season");
  return c.json(
    RepoChallengesResponse.parse({
      challenges: await challengeViews(rows, now),
      todayDayNumber: seasonDayAt(toSeason(seasonRow), now),
    }),
  );
}
