import { CLAIM_LIMITS } from "../constants";
import type { SeasonDefaults } from "../api";
import type { ChallengeStatus, ChallengeType, ClaimStatus, Difficulty } from "../domain";
import { DAY, HOUR } from "./time";
import { isUnlocked } from "./unlock";

type ClaimTiming = {
  type: ChallengeType;
  difficulty: Difficulty | null;
  claimDurationMinutes: number | null;
  maxClaimDays: number | null;
};

export type ClaimWindow = { expiresAt: Date; maxExpiresAt: Date | null };

/**
 * Expiry for a fresh claim.
 * - daily:  now + claim duration (agent-set, else season default by difficulty)
 * - season: must be renewed every `renewEveryHours`, hard cap at `maxClaimDays`
 */
export function claimWindow(c: ClaimTiming, defaults: SeasonDefaults, now: Date): ClaimWindow {
  if (c.type === "daily") {
    if (!c.difficulty) throw new Error("daily challenge without difficulty");
    const minutes = c.claimDurationMinutes ?? defaults.claimMinutes[c.difficulty];
    return { expiresAt: new Date(now.getTime() + minutes * 60_000), maxExpiresAt: null };
  }
  const maxExpiresAt = new Date(now.getTime() + (c.maxClaimDays ?? defaults.maxClaimDays) * DAY);
  return { expiresAt: renewedExpiry(maxExpiresAt, defaults, now), maxExpiresAt };
}

/** New expiry after a season-issue renewal. Never passes the hard cap. */
export function renewedExpiry(maxExpiresAt: Date, defaults: SeasonDefaults, now: Date): Date {
  const next = now.getTime() + defaults.renewEveryHours * HOUR;
  return new Date(Math.min(next, maxExpiresAt.getTime()));
}

/** A claim holds the issue while active and unexpired, or once a PR is linked. */
export function isClaimLive(
  claim: { status: ClaimStatus; expiresAt: string | Date | null },
  now: Date,
): boolean {
  if (claim.status === "pr_linked") return true;
  if (claim.status !== "active" || !claim.expiresAt) return false;
  return new Date(claim.expiresAt) > now;
}

export type ClaimBlock = "not_unlocked" | "not_claimable" | "already_claimed" | "claim_limit";

/** Why `member` can't claim `challenge` right now, or null if they can. */
export function claimBlockReason(input: {
  challenge: {
    type: ChallengeType;
    status: ChallengeStatus;
    unlockAt: string | Date;
    claim: { status: ClaimStatus; expiresAt: string | Date | null } | null;
  };
  /** The member's other live claims. */
  memberLiveClaims: { type: ChallengeType }[];
  now: Date;
}): ClaimBlock | null {
  const { challenge, memberLiveClaims, now } = input;
  if (!isUnlocked(challenge, now)) return "not_unlocked";
  if (challenge.status !== "open") return "not_claimable";
  if (challenge.claim && isClaimLive(challenge.claim, now)) return "already_claimed";
  const sameType = memberLiveClaims.filter((c) => c.type === challenge.type).length;
  if (sameType >= CLAIM_LIMITS[challenge.type]) return "claim_limit";
  return null;
}

/** Only the holder of an active (not PR-linked) season claim can renew it. */
export function canRenew(
  challenge: { type: ChallengeType },
  claim: { memberId: string; status: ClaimStatus; expiresAt: string | Date | null },
  memberId: string,
  now: Date,
): boolean {
  return (
    challenge.type === "season" &&
    claim.memberId === memberId &&
    claim.status === "active" &&
    isClaimLive(claim, now)
  );
}
