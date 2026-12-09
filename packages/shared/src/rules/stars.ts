import { trackFor, type ChallengeStatus, type ChallengeType, type ClaimStatus, type Difficulty, type StarKind, type Track } from "../domain";

type StarChallenge = { type: ChallengeType; difficulty: Difficulty | null; status: ChallengeStatus };
type StarClaim = { memberId: string; status: ClaimStatus; expiresAt: string | Date | null };

export type StarDecision =
  | { award: { kind: StarKind; track: Track } }
  | { award: null; reason: "no_claim" | "not_claimer" | "claim_not_live" | "not_open" | "not_linked" };

/**
 * Star 1: a PR authored by the claimer links the challenge's issue while the
 * claim is live. `linkedAt` is when the link appeared — PR open time, or the
 * edit time if "Closes #N" was added later.
 */
export function evaluatePrLinked(input: {
  challenge: StarChallenge;
  claim: StarClaim | null;
  prAuthorId: string;
  linkedAt: Date;
}): StarDecision {
  const { challenge, claim, prAuthorId, linkedAt } = input;
  if (challenge.status !== "open" && challenge.status !== "pr_open") return { award: null, reason: "not_open" };
  if (!claim) return { award: null, reason: "no_claim" };
  if (claim.memberId !== prAuthorId) return { award: null, reason: "not_claimer" };
  const live =
    claim.status === "pr_linked" ||
    (claim.status === "active" && !!claim.expiresAt && new Date(claim.expiresAt) > linkedAt);
  if (!live) return { award: null, reason: "claim_not_live" };
  return { award: { kind: "pr", track: trackFor(challenge) } };
}

/** Star 2: the claimer's linked PR is merged. */
export function evaluatePrMerged(input: {
  challenge: StarChallenge;
  claim: StarClaim | null;
  prAuthorId: string;
}): StarDecision {
  const { challenge, claim, prAuthorId } = input;
  if (!claim) return { award: null, reason: "no_claim" };
  if (claim.memberId !== prAuthorId) return { award: null, reason: "not_claimer" };
  if (claim.status !== "pr_linked") return { award: null, reason: "not_linked" };
  return { award: { kind: "merge", track: trackFor(challenge) } };
}
