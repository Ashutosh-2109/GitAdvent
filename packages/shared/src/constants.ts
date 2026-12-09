import type { ChallengeType, StarKind, Track } from "./domain";

/** Default timezone for seasons. Stored per season, so other chapters can change it. */
export const DEFAULT_TIMEZONE = "Asia/Kolkata";

/** Used when the agent or maintainer does not set a value on a challenge. */
export const DEFAULT_SEASON_DEFAULTS = {
  claimMinutes: { easy: 180, medium: 360, hard: 720 },
  maxClaimDays: 3,
  renewEveryHours: 24,
} as const;

export const SEASON_LENGTH = { min: 7, max: 14 } as const;

/** How many live claims a member can hold at once, per challenge type. */
export const CLAIM_LIMITS: Record<ChallengeType, number> = {
  daily: 1,
  season: 1,
};

export const CUSTOM_COMMENT_MAX = 1000;

/** Hidden marker so we can recognise our own claim comments on GitHub. */
export const COMMENT_MARKER = "<!-- gitadvent:claim -->";

/**
 * Star color *keys*. The actual colors live in packages/ui/src/tokens.css
 * (--star-<key>), so designers can change them without touching logic.
 */
export type StarColorKey =
  | "easy"
  | "medium"
  | "hard"
  | "merge"
  | "season-pr"
  | "season-merge";

export function starColorKey(track: Track, kind: StarKind): StarColorKey {
  if (track === "season") return kind === "pr" ? "season-pr" : "season-merge";
  return kind === "merge" ? "merge" : track;
}
