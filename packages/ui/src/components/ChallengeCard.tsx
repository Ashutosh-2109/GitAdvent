import type { ChallengeView, ClaimBlock, HighlightState, StarKind } from "@gitadvent/shared";
import { HIGHLIGHT_LABEL, trackFor } from "@gitadvent/shared";
import { Avatar, Button, Countdown, DifficultyTag, StarPair } from "./primitives";

const STATE_BORDER: Record<HighlightState, string> = {
  today: "border-l-hl-today",
  backlog: "border-l-hl-backlog",
  season: "border-l-hl-season",
  claimed_by_me: "border-l-hl-claimed-by-me",
  claimed_by_other: "border-l-hl-claimed-by-other",
  pr_open: "border-l-hl-pr-open",
  merged: "border-l-hl-merged",
};

const BLOCK_TEXT: Record<ClaimBlock, string> = {
  not_unlocked: "Not unlocked yet",
  not_claimable: "Not claimable",
  already_claimed: "Already claimed",
  claim_limit: "You already hold a claim of this type",
};

export type ChallengeCardProps = {
  challenge: ChallengeView;
  state: HighlightState;
  /** Stars the viewer has earned on this challenge. */
  myStars?: StarKind[];
  /** Why the viewer can't claim (null = can claim). Only shown for unclaimed challenges. */
  blockReason?: ClaimBlock | null;
  busy?: boolean;
  compact?: boolean;
  onOpen?: () => void;
  onClaim?: () => void;
  onRenew?: () => void;
  onRelease?: () => void;
};

export function ChallengeCard({
  challenge: c,
  state,
  myStars = [],
  blockReason = null,
  busy = false,
  compact = false,
  onOpen,
  onClaim,
  onRenew,
  onRelease,
}: ChallengeCardProps) {
  const claim = c.claim;
  const mine = state === "claimed_by_me";
  const claimable = state === "today" || state === "backlog" || state === "season";

  return (
    <article className={`rounded-card border border-border border-l-4 bg-surface ${STATE_BORDER[state]} ${compact ? "p-2.5" : "p-3"}`}>
      <div className="flex items-center gap-2 text-xs text-fg-muted">
        <DifficultyTag type={c.type} difficulty={c.difficulty} />
        <span className="truncate">
          {c.repo}#{c.issueNumber}
        </span>
        {c.dayNumber && <span>· Day {c.dayNumber}</span>}
        <span className="ml-auto">
          <StarPair track={trackFor(c)} earned={myStars} size={14} />
        </span>
      </div>

      <button onClick={onOpen} className="mt-1.5 block text-left text-sm font-semibold leading-snug text-fg hover:underline">
        {c.title}
      </button>

      {!compact && c.autoMerge && <p className="mt-1 text-[11px] text-fg-muted">⚡ Auto-merge enabled</p>}

      <div className="mt-2 flex items-center gap-2 text-xs">
        <span className="font-medium">{HIGHLIGHT_LABEL[state]}</span>

        {claim && (state === "claimed_by_other" || state === "pr_open" || mine) && (
          <span className="inline-flex items-center gap-1 text-fg-muted">
            <Avatar src={claim.member.avatarUrl} login={claim.member.login} size={16} />
            {mine ? "you" : claim.member.login}
            {claim.prNumber && <span>· PR #{claim.prNumber}</span>}
          </span>
        )}

        {claim?.expiresAt && (state === "claimed_by_other" || mine) && (
          <span className="inline-flex items-center gap-1 text-fg-muted">
            ⏳ <Countdown until={claim.expiresAt} />
          </span>
        )}

        <span className="ml-auto flex gap-1.5">
          {claimable && onClaim && (
            <Button size="sm" onClick={onClaim} disabled={busy || !!blockReason} title={blockReason ? BLOCK_TEXT[blockReason] : undefined}>
              Claim
            </Button>
          )}
          {mine && c.type === "season" && claim?.status === "active" && onRenew && (
            <Button size="sm" variant="secondary" onClick={onRenew} disabled={busy}>
              Renew
            </Button>
          )}
          {mine && claim?.status === "active" && onRelease && (
            <Button size="sm" variant="ghost" onClick={onRelease} disabled={busy}>
              Release
            </Button>
          )}
        </span>
      </div>

      {claimable && blockReason && !compact && <p className="mt-1 text-[11px] text-fg-muted">{BLOCK_TEXT[blockReason]}</p>}
    </article>
  );
}
