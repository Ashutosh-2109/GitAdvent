import type { ChallengeView } from "../api";
import { isClaimLive } from "./claims";
import { isUnlocked } from "./unlock";

/**
 * How a challenge should look for a given viewer — drives both the content
 * script's highlights on github.com and the badges in the side panel.
 * Colors per state live in packages/ui/src/tokens.css (--hl-<state>).
 */
export type HighlightState =
  | "today"
  | "backlog"
  | "season"
  | "claimed_by_me"
  | "claimed_by_other"
  | "pr_open"
  | "merged";

export function highlightState(
  c: ChallengeView,
  viewerId: string | null,
  todayDayNumber: number | null,
  now: Date,
): HighlightState | null {
  if (!isUnlocked(c, now)) return null;
  if (c.status === "closed") return null;
  if (c.status === "merged") return "merged";
  if (c.status === "pr_open") return "pr_open";
  if (c.claim && isClaimLive(c.claim, now)) {
    return c.claim.member.id === viewerId ? "claimed_by_me" : "claimed_by_other";
  }
  if (c.type === "season") return "season";
  return c.dayNumber === todayDayNumber ? "today" : "backlog";
}

/** Short labels for each state (badges on GitHub + cards in the panel). */
export const HIGHLIGHT_LABEL: Record<HighlightState, string> = {
  today: "Today",
  backlog: "Backlog",
  season: "Season",
  claimed_by_me: "Your claim",
  claimed_by_other: "Claimed",
  pr_open: "PR open",
  merged: "Merged",
};
