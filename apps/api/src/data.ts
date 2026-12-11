/**
 * Supabase rows → contract shapes (packages/shared/src/api.ts), plus the
 * loaders several routes share. Visibility and claim liveness come from
 * timestamps via the shared rules (AGENTS.md rule 8).
 */
import { db, scheduling } from "@gitadvent/core";
import {
  ChallengeView,
  ManagedSeason,
  Season,
  formatInviteCode,
  SeasonDefaults,
  isClaimLive,
  type ChallengeStatus,
  type ChallengeType,
  type ClaimStatus,
  type ClaimView,
  type Difficulty,
  type Member,
  type SeasonStatus,
} from "@gitadvent/shared";

type Res = { data: unknown; error: { message: string } | null };

/** Unwraps a query that must return data. */
export function must<R extends Res>(res: R, what: string): NonNullable<R["data"]> {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  if (res.data === null || res.data === undefined) throw new Error(`${what}: no data`);
  return res.data as NonNullable<R["data"]>;
}

/** Unwraps a maybeSingle() query. */
export function maybe<R extends Res>(res: R, what: string): R["data"] | null {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Ids in URLs are uuids; anything else would be a Postgres cast error, i.e. a 500. */
export const isUuid = (s: string | undefined): s is string => !!s && UUID.test(s);

/** Escapes LIKE wildcards so ilike() is a case-insensitive equals. */
export const likeExact = (s: string) => s.replace(/[\\%_]/g, "\\$&");

export const PG_UNIQUE_VIOLATION = "23505";

/** Claim statuses that hold the one_live_claim index slot. */
export const LIVE_CLAIM_STATUSES = ["active", "pr_linked"] as const;

// ---------- members ----------

export type MemberRow = { id: string; login: string; avatar_url: string };

export const toMember = (m: MemberRow): Member => ({ id: m.id, login: m.login, avatarUrl: m.avatar_url });

// ---------- seasons ----------

export const SEASON_SELECT = "*, orgs!inner(login)";

export type SeasonRow = {
  id: string;
  name: string;
  starts_on: string;
  length_days: number;
  unlock_time: string;
  timezone: string;
  status: SeasonStatus;
  defaults: unknown;
  invite_code: string;
  orgs: { login: string };
};

/** A Season is also a valid SeasonClock for the unlock rules. */
export function toSeason(row: SeasonRow): Season {
  return Season.parse({
    id: row.id,
    orgLogin: row.orgs.login,
    name: row.name,
    startsOn: row.starts_on,
    lengthDays: row.length_days,
    unlockTime: scheduling.normalizeTimeOfDay(row.unlock_time),
    timezone: row.timezone,
    status: row.status,
    defaults: SeasonDefaults.parse(row.defaults),
  });
}

/** Maintainers only: the season plus its invite code. */
export function toManagedSeason(row: SeasonRow): ManagedSeason {
  return ManagedSeason.parse({ ...toSeason(row), inviteCode: formatInviteCode(row.invite_code) });
}

export async function loadManagedSeason(seasonId: string): Promise<ManagedSeason | null> {
  if (!isUuid(seasonId)) return null;
  const row = maybe(await db().from("seasons").select(SEASON_SELECT).eq("id", seasonId).maybeSingle(), "load season");
  return row ? toManagedSeason(row) : null;
}

/** Joined with the season's invite code (season_members). Only members claim and rank. */
export async function isSeasonMember(seasonId: string, memberId: string): Promise<boolean> {
  const row = maybe(
    await db().from("season_members").select("season_id").eq("season_id", seasonId).eq("member_id", memberId).maybeSingle(),
    "load season membership",
  );
  return !!row;
}

export async function loadSeason(seasonId: string | undefined): Promise<Season | null> {
  if (!isUuid(seasonId)) return null;
  const row = maybe(await db().from("seasons").select(SEASON_SELECT).eq("id", seasonId).maybeSingle(), "load season");
  return row ? toSeason(row) : null;
}

// ---------- challenges ----------

export const CHALLENGE_SELECT = "*, repos!inner(full_name)";

export type ChallengeRow = {
  id: string;
  season_id: string;
  issue_number: number;
  title: string;
  url: string;
  type: ChallengeType;
  difficulty: Difficulty | null;
  day_number: number | null;
  unlock_at: string;
  claim_duration_minutes: number | null;
  max_claim_days: number | null;
  auto_merge: boolean;
  status: ChallengeStatus;
  repos: { full_name: string };
};

type ClaimRow = {
  id: string;
  challenge_id: string;
  status: ClaimStatus;
  claimed_at: string;
  expires_at: string | null;
  max_expires_at: string | null;
  last_renewed_at: string;
  pr_number: number | null;
  members: MemberRow;
};

function toClaimView(c: ClaimRow): ClaimView {
  return {
    id: c.id,
    member: toMember(c.members),
    status: c.status,
    claimedAt: c.claimed_at,
    expiresAt: c.expires_at,
    maxExpiresAt: c.max_expires_at,
    lastRenewedAt: c.last_renewed_at,
    prNumber: c.pr_number,
  };
}

/** The live claim per challenge id. Stale 'active' rows past expires_at are ignored. */
async function liveClaims(challengeIds: string[], now: Date): Promise<Map<string, ClaimView>> {
  const out = new Map<string, ClaimView>();
  if (challengeIds.length === 0) return out;
  const claims = must(
    await db()
      .from("claims")
      .select("*, members!inner(id, login, avatar_url)")
      .in("challenge_id", challengeIds)
      .in("status", LIVE_CLAIM_STATUSES),
    "load claims",
  );
  for (const c of claims) {
    if (isClaimLive({ status: c.status, expiresAt: c.expires_at }, now)) out.set(c.challenge_id, toClaimView(c));
  }
  return out;
}

function toChallengeView(row: ChallengeRow, claim: ClaimView | null): ChallengeView {
  return ChallengeView.parse({
    id: row.id,
    seasonId: row.season_id,
    repo: row.repos.full_name,
    issueNumber: row.issue_number,
    title: row.title,
    url: row.url,
    type: row.type,
    difficulty: row.difficulty,
    dayNumber: row.day_number,
    unlockAt: row.unlock_at,
    claimDurationMinutes: row.claim_duration_minutes,
    maxClaimDays: row.max_claim_days,
    autoMerge: row.auto_merge,
    status: row.status,
    claim,
  });
}

export async function challengeViews(rows: ChallengeRow[], now: Date): Promise<ChallengeView[]> {
  const claims = await liveClaims(
    rows.map((r) => r.id),
    now,
  );
  return rows.map((r) => toChallengeView(r, claims.get(r.id) ?? null));
}

export async function loadChallengeView(challengeId: string, now: Date): Promise<ChallengeView> {
  const row = must(await db().from("challenges").select(CHALLENGE_SELECT).eq("id", challengeId).single(), "load challenge");
  const [view] = await challengeViews([row], now);
  return view!;
}

const DIFFICULTY_ORDER: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

/** Newest day first, then easy → hard, then issue number. */
export function byDayThenDifficulty(a: ChallengeView, b: ChallengeView): number {
  return (
    (b.dayNumber ?? 0) - (a.dayNumber ?? 0) ||
    (a.difficulty ? DIFFICULTY_ORDER[a.difficulty] : 3) - (b.difficulty ? DIFFICULTY_ORDER[b.difficulty] : 3) ||
    a.issueNumber - b.issueNumber
  );
}
