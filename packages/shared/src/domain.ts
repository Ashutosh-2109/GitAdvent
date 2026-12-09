import { z } from "zod";

/**
 * Core domain enums. These mirror the Postgres enums in packages/db —
 * change both together (contract rule: both devs review).
 */
export const Difficulty = z.enum(["easy", "medium", "hard"]);
export type Difficulty = z.infer<typeof Difficulty>;

export const ChallengeType = z.enum(["daily", "season"]);
export type ChallengeType = z.infer<typeof ChallengeType>;

/** Leaderboard track. Season issues are their own track (no E/M/H). */
export const Track = z.enum(["easy", "medium", "hard", "season"]);
export type Track = z.infer<typeof Track>;

export const StarKind = z.enum(["pr", "merge"]);
export type StarKind = z.infer<typeof StarKind>;

/**
 * There is deliberately no "scheduled" status: visibility is derived from
 * unlock_at <= now(), so nothing has to flip state at unlock time.
 */
export const ChallengeStatus = z.enum([
  "open", // claimable once unlocked (or claimed — see claim)
  "pr_open", // claimer opened a linked PR
  "merged",
  "closed", // issue closed outside GitAdvent
]);
export type ChallengeStatus = z.infer<typeof ChallengeStatus>;

export const ClaimStatus = z.enum([
  "active", // ticking countdown
  "pr_linked", // linked PR opened in time — no expiry
  "released", // member gave it up
  "expired", // countdown ran out
  "done", // PR merged
]);
export type ClaimStatus = z.infer<typeof ClaimStatus>;

export const SeasonStatus = z.enum(["draft", "active", "ended"]);
export type SeasonStatus = z.infer<typeof SeasonStatus>;

export const IsoDateTime = z.iso.datetime({ offset: true });
export const IsoDate = z.iso.date();
/** "HH:MM", 24h, in the season's timezone. */
export const TimeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export function trackFor(c: { type: ChallengeType; difficulty: Difficulty | null }): Track {
  if (c.type === "season") return "season";
  if (!c.difficulty) throw new Error("daily challenge without difficulty");
  return c.difficulty;
}
