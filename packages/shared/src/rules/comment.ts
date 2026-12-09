import { COMMENT_MARKER } from "../constants";
import type { ChallengeType } from "../domain";
import { formatDeadline } from "./time";

/**
 * Claim comments are posted from the member's own GitHub account so people
 * without the extension can see the lock. Custom text is allowed, but the
 * GitAdvent footer is always appended — callers can't opt out.
 */

const DEFAULT_TEXT: Record<ChallengeType, string> = {
  daily: "I'm picking this up as today's GitAdvent challenge 🌟",
  season: "I'm working on this as a GitAdvent season issue and will renew my claim daily while I'm on it.",
};

function footer(line: string) {
  return `\n\n---\n<sub>🎄 ${line}</sub>`;
}

export function buildClaimComment(input: {
  type: ChallengeType;
  expiresAt: Date;
  timezone: string;
  custom?: string | null;
}): string {
  const body = input.custom?.trim() || DEFAULT_TEXT[input.type];
  const until = formatDeadline(input.expiresAt, input.timezone);
  const renew = input.type === "season" ? " (renewed daily)" : "";
  return `${COMMENT_MARKER}\n${body}${footer(`Claimed via GitAdvent · locked until **${until}**${renew}`)}`;
}

export function buildPrLinkedComment(input: { custom?: string | null; type: ChallengeType; prNumber: number }): string {
  const body = input.custom?.trim() || DEFAULT_TEXT[input.type];
  return `${COMMENT_MARKER}\n${body}${footer(`Claimed via GitAdvent · PR #${input.prNumber} opened — locked until it's merged or closed`)}`;
}

export function buildReleasedComment(): string {
  return `${COMMENT_MARKER}\n🔓 I've released this issue — it's open for anyone again.${footer("Released via GitAdvent")}`;
}

export function buildExpiredComment(): string {
  return `${COMMENT_MARKER}\n⌛ My claim ran out — this issue is free again.${footer("Claim expired on GitAdvent")}`;
}
