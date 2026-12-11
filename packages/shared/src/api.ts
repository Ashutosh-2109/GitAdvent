/**
 * API contract between apps/extension and apps/api (and the shapes apps/mcp
 * writes). Every request/response body is a zod schema here; types are inferred.
 * Changing this file = contract change → both devs review.
 */
import { z } from "zod";
import { CUSTOM_COMMENT_MAX, SEASON_LENGTH } from "./constants";
import { normalizeInviteCode } from "./rules/invite-code";
import {
  ChallengeStatus,
  ChallengeType,
  ClaimStatus,
  Difficulty,
  IsoDate,
  IsoDateTime,
  SeasonStatus,
  StarKind,
  TimeOfDay,
  Track,
} from "./domain";

// ---------- building blocks ----------

export const Member = z.object({
  id: z.string(),
  login: z.string(),
  avatarUrl: z.string(),
});
export type Member = z.infer<typeof Member>;

export const SeasonDefaults = z.object({
  claimMinutes: z.object({
    easy: z.number().int().positive(),
    medium: z.number().int().positive(),
    hard: z.number().int().positive(),
  }),
  maxClaimDays: z.number().int().positive(),
  renewEveryHours: z.number().int().positive(),
});
export type SeasonDefaults = z.infer<typeof SeasonDefaults>;

export const Season = z.object({
  id: z.string(),
  orgLogin: z.string(),
  name: z.string(),
  startsOn: IsoDate,
  lengthDays: z.number().int().min(SEASON_LENGTH.min).max(SEASON_LENGTH.max),
  unlockTime: TimeOfDay,
  timezone: z.string(),
  status: SeasonStatus,
  defaults: SeasonDefaults,
});
export type Season = z.infer<typeof Season>;

/**
 * A season as its maintainers see it: plus the invite code members join with
 * ("XXXX-XXXX"). Members' reads (today, calendar, /me) never carry the code.
 */
export const ManagedSeason = Season.extend({ inviteCode: z.string() });
export type ManagedSeason = z.infer<typeof ManagedSeason>;

export const ClaimView = z.object({
  id: z.string(),
  member: Member,
  status: ClaimStatus,
  claimedAt: IsoDateTime,
  /** null once a PR is linked (no expiry). */
  expiresAt: IsoDateTime.nullable(),
  /** Season issues only: hard cap regardless of renewals. */
  maxExpiresAt: IsoDateTime.nullable(),
  lastRenewedAt: IsoDateTime,
  prNumber: z.number().int().nullable(),
});
export type ClaimView = z.infer<typeof ClaimView>;

export const ChallengeView = z.object({
  id: z.string(),
  seasonId: z.string(),
  repo: z.string(), // "owner/name"
  issueNumber: z.number().int(),
  title: z.string(),
  url: z.string(),
  type: ChallengeType,
  difficulty: Difficulty.nullable(),
  dayNumber: z.number().int().nullable(),
  unlockAt: IsoDateTime,
  claimDurationMinutes: z.number().int().nullable(),
  maxClaimDays: z.number().int().nullable(),
  autoMerge: z.boolean(),
  status: ChallengeStatus,
  /** The live claim (active or pr_linked), if any. */
  claim: ClaimView.nullable(),
});
export type ChallengeView = z.infer<typeof ChallengeView>;

export const Star = z.object({
  id: z.string(),
  challengeId: z.string(),
  kind: StarKind,
  track: Track,
  earnedAt: IsoDateTime,
  earnedOn: IsoDate,
});
export type Star = z.infer<typeof Star>;

export const Streak = z.object({ current: z.number().int(), best: z.number().int() });
export type Streak = z.infer<typeof Streak>;

// ---------- auth ----------

export const AuthExchangeRequest = z.object({ code: z.string().min(1) });
export const AuthExchangeResponse = z.object({ token: z.string(), member: Member });
export type AuthExchangeResponse = z.infer<typeof AuthExchangeResponse>;

// ---------- member reads ----------

export const MeResponse = z.object({
  member: Member,
  stars: z.array(Star),
  streak: Streak,
  activeClaims: z.array(ChallengeView),
  /** Seasons this member joined with an invite code (draft and active; ended ones are left out). Empty = show onboarding. */
  joinedSeasons: z.array(Season),
  /** Org logins of joinedSeasons, plus the installed orgs this member maintains. */
  orgs: z.array(z.string()),
  /** Org logins where this member is a maintainer (sees the Manage tab). */
  maintainerOf: z.array(z.string()),
});
export type MeResponse = z.infer<typeof MeResponse>;

export const TodayResponse = z.object({
  season: Season.nullable(),
  /** 1-based day of the season, null if outside the season. */
  dayNumber: z.number().int().nullable(),
  today: z.array(ChallengeView),
  backlog: z.array(ChallengeView),
  seasonIssues: z.array(ChallengeView),
});
export type TodayResponse = z.infer<typeof TodayResponse>;

export const RepoChallengesResponse = z.object({
  challenges: z.array(ChallengeView),
  todayDayNumber: z.number().int().nullable(),
});
export type RepoChallengesResponse = z.infer<typeof RepoChallengesResponse>;

export const LeaderboardTrack = z.enum(["overall", ...Track.options]);
export type LeaderboardTrack = z.infer<typeof LeaderboardTrack>;

export const LeaderboardRow = z.object({
  rank: z.number().int(),
  member: Member,
  stars: z.number().int(),
  lastStarAt: IsoDateTime.nullable(),
  streak: z.number().int(),
});
export type LeaderboardRow = z.infer<typeof LeaderboardRow>;

export const LeaderboardResponse = z.object({
  track: LeaderboardTrack,
  rows: z.array(LeaderboardRow),
});
export type LeaderboardResponse = z.infer<typeof LeaderboardResponse>;

export const CalendarDay = z.object({
  dayNumber: z.number().int(),
  date: IsoDate,
  unlockAt: IsoDateTime,
  unlocked: z.boolean(),
  /** One entry per daily challenge that day, with the viewer's stars on it. */
  slots: z.array(
    z.object({
      challengeId: z.string(),
      difficulty: Difficulty,
      myStars: z.array(StarKind),
    }),
  ),
});
export type CalendarDay = z.infer<typeof CalendarDay>;

export const CalendarResponse = z.object({ season: Season, days: z.array(CalendarDay) });
export type CalendarResponse = z.infer<typeof CalendarResponse>;

// ---------- member actions ----------

export const ClaimRequest = z.object({
  /** Custom comment text. The GitAdvent footer is always appended server-side. */
  comment: z.string().trim().max(CUSTOM_COMMENT_MAX).optional(),
});
export type ClaimRequest = z.infer<typeof ClaimRequest>;

export const ClaimResponse = z.object({ challenge: ChallengeView });
export type ClaimResponse = z.infer<typeof ClaimResponse>;

/** POST /seasons/join. The code is normalized (case, spaces and dashes don't matter). */
export const JoinSeasonRequest = z.object({ code: z.string().trim().min(1, "Enter an invite code").transform(normalizeInviteCode) });
export type JoinSeasonRequest = z.input<typeof JoinSeasonRequest>;

export const JoinSeasonResponse = z.object({
  season: Season,
  /** true when the member had already joined (joining is idempotent). */
  alreadyMember: z.boolean(),
});
export type JoinSeasonResponse = z.infer<typeof JoinSeasonResponse>;

// ---------- scheduling (shared by MCP tools and the Manage tab) ----------

export const ScheduleItem = z
  .object({
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
    issueNumber: z.number().int().positive(),
    type: ChallengeType,
    difficulty: Difficulty.nullable().optional(),
    dayNumber: z.number().int().min(1).max(SEASON_LENGTH.max).nullable().optional(),
    /** Override the computed unlock time (e.g. to unlock live during a demo). */
    unlockAt: IsoDateTime.optional(),
    claimDurationMinutes: z.number().int().min(15).max(7 * 24 * 60).optional(),
    maxClaimDays: z.number().int().min(1).max(SEASON_LENGTH.max).optional(),
    autoMerge: z.boolean().default(false),
    rationale: z.string().max(2000).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type === "daily") {
      if (!v.difficulty) ctx.addIssue({ code: "custom", path: ["difficulty"], message: "daily challenges need a difficulty" });
      if (!v.dayNumber) ctx.addIssue({ code: "custom", path: ["dayNumber"], message: "daily challenges need a dayNumber" });
    }
    if (v.type === "season" && v.dayNumber) {
      ctx.addIssue({ code: "custom", path: ["dayNumber"], message: "season challenges have no dayNumber" });
    }
  });
export type ScheduleItem = z.infer<typeof ScheduleItem>;

export const ChallengePatch = z.object({
  type: ChallengeType.optional(),
  difficulty: Difficulty.nullable().optional(),
  dayNumber: z.number().int().min(1).max(SEASON_LENGTH.max).nullable().optional(),
  unlockAt: IsoDateTime.optional(),
  claimDurationMinutes: z.number().int().min(15).max(7 * 24 * 60).nullable().optional(),
  maxClaimDays: z.number().int().min(1).max(SEASON_LENGTH.max).nullable().optional(),
  autoMerge: z.boolean().optional(),
});
export type ChallengePatch = z.infer<typeof ChallengePatch>;

export const ScheduleResponse = z.object({
  season: ManagedSeason,
  /** Includes hidden (not yet unlocked) challenges — maintainers only. */
  challenges: z.array(ChallengeView),
});
export type ScheduleResponse = z.infer<typeof ScheduleResponse>;

export const SeasonCreate = Season.pick({
  name: true,
  startsOn: true,
  lengthDays: true,
  unlockTime: true,
  timezone: true,
}).extend({
  defaults: SeasonDefaults.optional(),
  /** Omitted: POST /orgs/:org/seasons (Manage tab) makes it "active", MCP create_season makes it "draft". An org has at most one active season. */
  status: z.enum(["draft", "active"]).optional(),
});
export type SeasonCreate = z.infer<typeof SeasonCreate>;

/** PATCH /seasons/:id. Dates and length are fixed once created (challenges' unlock_at derive from them). */
export const SeasonPatch = z
  .object({
    name: z.string().trim().min(1).optional(),
    /** Allowed moves: canChangeSeasonStatus() in rules/season.ts. */
    status: SeasonStatus.optional(),
  })
  .refine((p) => p.name !== undefined || p.status !== undefined, { message: "Nothing to change" });
export type SeasonPatch = z.infer<typeof SeasonPatch>;

/** GET /orgs/:org/seasons (maintainers): every season, newest start first, drafts included. */
export const SeasonsResponse = z.object({ seasons: z.array(ManagedSeason) });
export type SeasonsResponse = z.infer<typeof SeasonsResponse>;

/** POST /seasons/:id/invite-code (maintainers): a fresh code; the old one stops working, members stay. */
export const InviteCodeResponse = z.object({ seasonId: z.string(), inviteCode: z.string() });
export type InviteCodeResponse = z.infer<typeof InviteCodeResponse>;

export const ApiKeyCreated = z.object({ id: z.string(), prefix: z.string(), key: z.string() });
export type ApiKeyCreated = z.infer<typeof ApiKeyCreated>;

// ---------- errors ----------

export const ErrorCode = z.enum([
  "unauthenticated",
  "forbidden",
  "not_found",
  "validation",
  "not_unlocked",
  "already_claimed",
  "claim_limit",
  "not_claimable",
  "not_renewable",
  "github_error",
  /** POST /seasons/join: no season has this code (or it was rotated). */
  "invalid_code",
  /** POST /seasons/join: the season is over. */
  "season_ended",
  /** Claiming in a season you haven't joined. */
  "not_a_member",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ApiError = z.object({ code: ErrorCode, message: z.string() });
export type ApiError = z.infer<typeof ApiError>;
