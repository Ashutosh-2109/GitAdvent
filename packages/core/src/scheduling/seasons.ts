/**
 * Season management and read-only monitoring queries (get_seasons, create_season,
 * get_season_status, get_unclaimed_issues, get_expired_claims).
 */
import type { Database } from "@gitadvent/db";
import {
  DEFAULT_SEASON_DEFAULTS,
  DEFAULT_TIMEZONE,
  SEASON_LENGTH,
  SeasonCreate,
  SeasonStatus,
  addDays,
  canChangeSeasonStatus,
  daysBetween,
  isClaimLive,
  isUnlocked,
  localDate,
  seasonDayAt,
  type ChallengeStatus,
  type ChallengeType,
  type ClaimStatus,
  type Difficulty,
  type SeasonDefaults,
  type SeasonPatch,
} from "@gitadvent/shared";
import { db } from "../db";
import { SchedulingError } from "./errors";
import type { OrgContext } from "./github";

export type SeasonRow = Database["public"]["Tables"]["seasons"]["Row"];

export function normalizeTimeOfDay(time: string): string {
  // Postgres `time` columns return "HH:MM:SS"; shared rules expect "HH:MM".
  const parts = time.trim().split(":");
  return `${(parts[0] ?? "00").padStart(2, "0")}:${(parts[1] ?? "00").padStart(2, "0")}`;
}

export function seasonClockFromRow(row: SeasonRow) {
  return {
    startsOn: row.starts_on,
    lengthDays: row.length_days,
    unlockTime: normalizeTimeOfDay(row.unlock_time),
    timezone: row.timezone,
  };
}

export async function requireOrgSeason(orgId: string, seasonId: string): Promise<SeasonRow> {
  const { data, error } = await db()
    .from("seasons")
    .select("*")
    .eq("id", seasonId)
    .eq("org_id", orgId)
    .maybeSingle();

  if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to load season: ${error.message}`);
  if (!data) throw new SchedulingError("NOT_FOUND", `Season "${seasonId}" not found for this organization`);
  return data;
}

export async function listSeasons(
  orgId: string,
  opts: { status?: SeasonStatus } = {},
) {
  let query = db()
    .from("seasons")
    .select("id, org_id, name, starts_on, length_days, unlock_time, timezone, status, defaults, created_at")
    .eq("org_id", orgId)
    .order("starts_on", { ascending: false });

  if (opts.status) query = query.eq("status", opts.status);

  const { data, error } = await query;
  if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to fetch seasons: ${error.message}`);

  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    starts_on: s.starts_on,
    length_days: s.length_days,
    unlock_time: normalizeTimeOfDay(s.unlock_time),
    timezone: s.timezone,
    status: s.status,
    defaults: (s.defaults as SeasonDefaults | null) ?? DEFAULT_SEASON_DEFAULTS,
  }));
}

export async function createSeason(
  org: OrgContext,
  input: {
    name: string;
    starts_on?: string;
    start_at?: string;
    end_at?: string;
    length_days?: number;
    duration_days?: number;
    unlock_time?: string;
    daily_unlock_time?: string;
    timezone?: string;
    status?: "draft" | "active";
    defaults?: SeasonDefaults;
  },
) {
  const timezone = input.timezone?.trim() || DEFAULT_TIMEZONE;
  const startsOn =
    input.starts_on ??
    (input.start_at
      ? /^\d{4}-\d{2}-\d{2}$/.test(input.start_at)
        ? input.start_at
        : localDate(new Date(input.start_at), timezone)
      : undefined);

  if (!startsOn) {
    throw new SchedulingError("VALIDATION_ERROR", "starts_on (YYYY-MM-DD) or start_at is required");
  }

  let lengthDays = input.length_days ?? input.duration_days;
  if (lengthDays === undefined && input.end_at) {
    const endDate = /^\d{4}-\d{2}-\d{2}$/.test(input.end_at)
      ? input.end_at
      : localDate(new Date(input.end_at), timezone);
    lengthDays = daysBetween(startsOn, endDate) + 1;
  }
  lengthDays ??= 10;

  const unlockTime = normalizeTimeOfDay(input.unlock_time ?? input.daily_unlock_time ?? "18:00");

  const parsed = SeasonCreate.safeParse({
    name: input.name,
    startsOn,
    lengthDays,
    unlockTime,
    timezone,
    ...(input.defaults ? { defaults: input.defaults } : {}),
  });

  if (!parsed.success) {
    throw new SchedulingError(
      "VALIDATION_ERROR",
      `Invalid season configuration (length must be ${SEASON_LENGTH.min}–${SEASON_LENGTH.max} days, unlockTime HH:MM): ${parsed.error.issues.map((i) => i.message).join("; ")}`,
    );
  }

  const client = db();
  const newStart = parsed.data.startsOn;
  const newEnd = addDays(newStart, parsed.data.lengthDays - 1);

  const { data: existingSeasons, error: exErr } = await client
    .from("seasons")
    .select("id, name, starts_on, length_days, status")
    .eq("org_id", org.id)
    .in("status", ["draft", "active"]);

  if (exErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to check existing seasons: ${exErr.message}`);

  for (const existing of existingSeasons ?? []) {
    const exEnd = addDays(existing.starts_on, existing.length_days - 1);
    if (newStart <= exEnd && existing.starts_on <= newEnd) {
      throw new SchedulingError(
        "CONFLICT",
        `Date range ${newStart}..${newEnd} overlaps existing ${existing.status} season "${existing.name}" (${existing.starts_on}..${exEnd})`,
      );
    }
  }

  const defaults = parsed.data.defaults ?? DEFAULT_SEASON_DEFAULTS;
  const status = input.status ?? "draft";
  if (status === "active") await assertNoOtherActiveSeason(org.id);

  const { data: created, error: insErr } = await client
    .from("seasons")
    .insert({
      org_id: org.id,
      name: parsed.data.name,
      starts_on: parsed.data.startsOn,
      length_days: parsed.data.lengthDays,
      unlock_time: parsed.data.unlockTime,
      timezone: parsed.data.timezone,
      status,
      defaults,
    })
    .select("id, name, starts_on, length_days, unlock_time, timezone, status, defaults")
    .single();

  if (insErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to create season: ${insErr.message}`);

  return {
    season_id: created.id,
    name: created.name,
    starts_on: created.starts_on,
    ends_on: addDays(created.starts_on, created.length_days - 1),
    length_days: created.length_days,
    unlock_time: normalizeTimeOfDay(created.unlock_time),
    timezone: created.timezone,
    status: created.status,
    validation_summary: "Season validated and created successfully",
  };
}

/**
 * Members only ever see an org's one active season (/orgs/:org/today), so a
 * second one would hide the first. End the current season before starting another.
 */
async function assertNoOtherActiveSeason(orgId: string, exceptSeasonId?: string): Promise<void> {
  let query = db().from("seasons").select("id, name").eq("org_id", orgId).eq("status", "active");
  if (exceptSeasonId) query = query.neq("id", exceptSeasonId);
  const { data, error } = await query.limit(1).maybeSingle();
  if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to check active seasons: ${error.message}`);
  if (data) throw new SchedulingError("CONFLICT", `"${data.name}" is already active. End it before starting another season.`);
}

/** Renames a season or moves it along draft → active → ended (canChangeSeasonStatus). */
export async function updateSeason(orgId: string, seasonId: string, patch: SeasonPatch): Promise<void> {
  const season = await requireOrgSeason(orgId, seasonId);
  if (patch.status && !canChangeSeasonStatus(season.status, patch.status)) {
    throw new SchedulingError("VALIDATION_ERROR", `A season can't go from ${season.status} to ${patch.status}`);
  }
  if (patch.status === "active" && season.status !== "active") await assertNoOtherActiveSeason(orgId, seasonId);

  const { error } = await db()
    .from("seasons")
    .update({ ...(patch.name !== undefined && { name: patch.name }), ...(patch.status && { status: patch.status }) })
    .eq("id", seasonId);
  if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to update season: ${error.message}`);
}

export async function getSeasonStatus(orgId: string, seasonId: string) {
  const season = await requireOrgSeason(orgId, seasonId);
  const now = new Date();
  const clock = seasonClockFromRow(season);
  const currentDay = seasonDayAt(clock, now);
  const client = db();

  const { data: challenges, error: chErr } = await client
    .from("challenges")
    .select("id, type, difficulty, day_number, unlock_at, status")
    .eq("season_id", season.id);

  if (chErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to load season challenges: ${chErr.message}`);

  const challengeIds = (challenges ?? []).map((c) => c.id);
  const [claimsRes, starsRes] = await Promise.all([
    challengeIds.length > 0
      ? client.from("claims").select("id, challenge_id, status, expires_at").in("challenge_id", challengeIds)
      : Promise.resolve({ data: [] as Array<{ id: string; challenge_id: string; status: ClaimStatus; expires_at: string | null }>, error: null }),
    client.from("stars").select("id").eq("season_id", season.id),
  ]);

  if (claimsRes.error) throw new SchedulingError("INTERNAL_ERROR", `Failed to load claims: ${claimsRes.error.message}`);
  if (starsRes.error) throw new SchedulingError("INTERNAL_ERROR", `Failed to load stars: ${starsRes.error.message}`);

  let published = 0;
  let upcoming = 0;
  const byStatus: Record<ChallengeStatus, number> = { open: 0, pr_open: 0, merged: 0, closed: 0 };
  const byTrack: Record<Difficulty | "season", number> = { easy: 0, medium: 0, hard: 0, season: 0 };

  for (const ch of challenges ?? []) {
    if (isUnlocked({ unlockAt: ch.unlock_at }, now)) published++;
    else upcoming++;
    byStatus[ch.status as ChallengeStatus]++;
    if (ch.type === "season") byTrack.season++;
    else if (ch.difficulty) byTrack[ch.difficulty as Difficulty]++;
  }

  let liveClaims = 0;
  let expiredUnprocessedClaims = 0;
  for (const cl of claimsRes.data ?? []) {
    if (isClaimLive({ status: cl.status as ClaimStatus, expiresAt: cl.expires_at }, now)) {
      liveClaims++;
    } else if (cl.status === "active" && cl.expires_at && new Date(cl.expires_at) <= now) {
      expiredUnprocessedClaims++;
    }
  }

  return {
    season: {
      id: season.id,
      name: season.name,
      status: season.status,
      starts_on: season.starts_on,
      ends_on: addDays(season.starts_on, season.length_days - 1),
      length_days: season.length_days,
      unlock_time: normalizeTimeOfDay(season.unlock_time),
      timezone: season.timezone,
      current_day: currentDay,
    },
    total_scheduled: challenges?.length ?? 0,
    published,
    upcoming,
    counts_by_status: byStatus,
    counts_by_difficulty: byTrack,
    live_claims: liveClaims,
    expired_unprocessed_claims: expiredUnprocessedClaims,
    stars_awarded: starsRes.data?.length ?? 0,
  };
}

export async function getUnclaimedIssues(
  orgId: string,
  input: { season_id: string; older_than_minutes?: number; difficulty?: Difficulty },
) {
  const season = await requireOrgSeason(orgId, input.season_id);
  const now = new Date();
  const client = db();

  let chQuery = client
    .from("challenges")
    .select("id, repo_id, issue_number, title, url, type, difficulty, day_number, unlock_at, status, repos!inner(full_name)")
    .eq("season_id", season.id)
    .eq("status", "open")
    .lte("unlock_at", now.toISOString())
    .order("unlock_at", { ascending: true });

  if (input.difficulty) chQuery = chQuery.eq("difficulty", input.difficulty);

  const { data: challenges, error: chErr } = await chQuery;
  if (chErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to load challenges: ${chErr.message}`);

  const ids = (challenges ?? []).map((c) => c.id);
  const { data: claims, error: clErr } =
    ids.length > 0
      ? await client.from("claims").select("challenge_id, status, expires_at").in("challenge_id", ids).in("status", ["active", "pr_linked"])
      : { data: [] as Array<{ challenge_id: string; status: ClaimStatus; expires_at: string | null }>, error: null };

  if (clErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to load claims: ${clErr.message}`);

  const claimedIds = new Set(
    (claims ?? [])
      .filter((cl) => isClaimLive({ status: cl.status as ClaimStatus, expiresAt: cl.expires_at }, now))
      .map((cl) => cl.challenge_id),
  );

  const items = (challenges ?? [])
    .filter((ch) => !claimedIds.has(ch.id))
    .map((ch) => {
      const minutesUnclaimed = Math.max(0, Math.floor((now.getTime() - Date.parse(ch.unlock_at)) / 60_000));
      const repoObj = ch.repos as unknown as { full_name: string };
      return {
        schedule_id: ch.id,
        repo: repoObj.full_name,
        issue_number: ch.issue_number,
        title: ch.title,
        url: ch.url,
        type: ch.type as ChallengeType,
        difficulty: ch.difficulty as Difficulty | null,
        day_number: ch.day_number,
        unlock_at: ch.unlock_at,
        minutes_unclaimed: minutesUnclaimed,
        status: ch.status,
      };
    })
    .filter((item) => (input.older_than_minutes !== undefined ? item.minutes_unclaimed >= input.older_than_minutes : true));

  return {
    season_id: season.id,
    count: items.length,
    unclaimed: items,
  };
}

export async function getExpiredClaims(
  orgId: string,
  input: { season_id?: string; before?: string } = {},
) {
  const cutoff = input.before ? new Date(input.before) : new Date();
  if (Number.isNaN(cutoff.getTime())) {
    throw new SchedulingError("VALIDATION_ERROR", `Invalid "before" timestamp: ${input.before}`);
  }

  const client = db();
  if (input.season_id) {
    await requireOrgSeason(orgId, input.season_id);
  }

  let query = client
    .from("claims")
    .select(
      "id, challenge_id, member_id, status, claimed_at, expires_at, last_renewed_at, challenges!inner(id, season_id, issue_number, title, seasons!inner(org_id), repos!inner(full_name)), members!inner(login)",
    )
    .eq("status", "active")
    .lte("expires_at", cutoff.toISOString())
    .eq("challenges.seasons.org_id", orgId)
    .order("expires_at", { ascending: true });

  if (input.season_id) {
    query = query.eq("challenges.season_id", input.season_id);
  }

  const { data, error } = await query;
  if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to query expired claims: ${error.message}`);

  const expired = (data ?? []).map((row) => {
    const ch = row.challenges as unknown as { id: string; season_id: string; issue_number: number; title: string; repos: { full_name: string } };
    const member = row.members as unknown as { login: string };
    return {
      claim_id: row.id,
      schedule_id: row.challenge_id,
      season_id: ch.season_id,
      repo: ch.repos.full_name,
      issue_number: ch.issue_number,
      title: ch.title,
      member_login: member.login,
      claimed_at: row.claimed_at,
      expires_at: row.expires_at,
      last_renewed_at: row.last_renewed_at,
      status: row.status,
    };
  });

  return {
    as_of: cutoff.toISOString(),
    count: expired.length,
    expired_claims: expired,
  };
}
