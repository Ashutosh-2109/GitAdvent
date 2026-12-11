import type { ReactNode } from "react";
import type { ChallengeView, ClaimBlock, Difficulty, HighlightState, StarKind } from "@gitadvent/shared";
import { trackFor } from "@gitadvent/shared";
import { Icon } from "./icons";
import { Avatar, Button, Countdown, DifficultyTag, StarPair, TONE, toneOf } from "./primitives";

const BLOCK_TEXT: Record<ClaimBlock, string> = {
  not_unlocked: "Not unlocked yet.",
  not_claimable: "Not claimable.",
  already_claimed: "Already claimed.",
  claim_limit: "You already hold a claim of this type.",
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

/** One issue card. Season issues get the Season-tab layout, daily ones the Today-tab layout. */
export function ChallengeCard(props: ChallengeCardProps) {
  return props.challenge.type === "season" ? <SeasonCard {...props} /> : <DailyCard {...props} />;
}

const Dot = () => <span aria-hidden className="size-[3px] shrink-0 rounded-full bg-fg-subtle" />;

function DailyCard({ challenge: c, state, myStars = [], blockReason = null, busy = false, compact = false, onOpen, onClaim, onRelease }: ChallengeCardProps) {
  const tone = TONE[toneOf(c.type, c.difficulty)];
  const claimable = state === "today" || state === "backlog";
  const mine = state === "claimed_by_me";

  return (
    <article
      data-state={state}
      className={`relative flex flex-col gap-[5px] overflow-hidden rounded-[20px] border border-border bg-surface ${compact ? "py-2.5 pr-3 pl-4" : "py-3 pr-[19px] pl-[22px]"}`}
    >
      <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${tone.strip}`} />

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-[9px] text-xs leading-4">
          <DifficultyTag type={c.type} difficulty={c.difficulty} />
          <span className="min-w-0 truncate font-mono text-fg-muted">{c.repo}</span>
          <span className="shrink-0 font-mono text-accent-text">#{c.issueNumber}</span>
          {c.dayNumber && !compact && (
            <>
              <Dot />
              <span className="flex shrink-0 items-center gap-1.5 font-medium text-fg-muted">
                <Icon name="calendar" size={13} />
                Day {c.dayNumber}
              </span>
            </>
          )}
        </div>
        <StarPair track={trackFor(c)} earned={myStars} size={compact ? 13 : 15} />
      </div>

      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <button
            onClick={onOpen}
            className={`text-left font-semibold tracking-[-0.21px] text-fg hover:underline ${compact ? "text-sm leading-5" : "text-lg leading-[25px]"}`}
          >
            {c.title}
          </button>
          <StatusLine challenge={c} state={state} />
          {claimable && blockReason && !compact && <p className="text-[11px] text-fg-muted">{BLOCK_TEXT[blockReason]}</p>}
        </div>

        {claimable && onClaim && (
          <Button
            variant="outline"
            tone={c.difficulty ?? "easy"}
            className={compact ? "w-[72px]" : "w-[88px]"}
            onClick={onClaim}
            disabled={busy || !!blockReason}
            title={blockReason ? BLOCK_TEXT[blockReason] : undefined}
            icon={blockReason ? "lock" : undefined}
          >
            Claim
          </Button>
        )}
        {mine && c.claim?.status === "active" && onRelease && (
          <Button variant="secondary" size="sm" className="shrink-0" onClick={onRelease} disabled={busy}>
            Release
          </Button>
        )}
      </div>
    </article>
  );
}

function SeasonCard({ challenge: c, state, myStars = [], blockReason = null, busy = false, onOpen, onClaim, onRenew, onRelease }: ChallengeCardProps) {
  const mine = state === "claimed_by_me";
  const claimable = state === "season";

  return (
    <article
      data-state={state}
      className={`flex flex-col gap-[7px] rounded-card border bg-surface px-3 py-[11px] shadow-[0_3px_8px_rgb(0_0_0/0.2)] ${mine ? "border-border-strong" : "border-border"}`}
    >
      <div className="flex items-center gap-2">
        <DifficultyTag type="season" difficulty={null} size="sm" />
        <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] leading-4 text-fg-muted">
          {c.repo}#{c.issueNumber}
        </span>
        <StarPair track="season" earned={myStars} size={13} gap="gap-1" />
      </div>

      <button onClick={onOpen} className="text-left text-[14.5px] leading-5 font-semibold tracking-[-0.2px] text-fg hover:underline">
        {c.title}
      </button>

      <div className={`h-px w-full ${mine ? "bg-border-strong" : "bg-border"}`} />

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-[3px] leading-[15px]">
          {claimable ? (
            <>
              <span className="text-[11.5px] font-semibold text-accent-text">Season</span>
              <span className="text-[11px] text-fg-muted">
                {blockReason ? BLOCK_TEXT[blockReason] : `Renew daily · up to ${c.maxClaimDays ?? "a few"} days`}
              </span>
            </>
          ) : (
            <StatusLine challenge={c} state={state} stacked />
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {claimable && onClaim && (
            <Button
              variant={blockReason ? "secondary" : "primary"}
              size="sm"
              className={blockReason ? "text-fg-muted" : ""}
              icon={blockReason ? "lock" : undefined}
              onClick={onClaim}
              disabled={busy || !!blockReason}
              title={blockReason ? BLOCK_TEXT[blockReason] : undefined}
            >
              Claim
            </Button>
          )}
          {mine && c.claim?.status === "active" && onRenew && (
            <Button size="sm" icon="cycle" onClick={onRenew} disabled={busy}>
              Renew
            </Button>
          )}
          {mine && c.claim?.status === "active" && onRelease && (
            <Button variant="secondary" size="sm" onClick={onRelease} disabled={busy}>
              Release
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

/** The one-line status under a title: claimed by, countdown, PR, backlog, auto-merge. */
function StatusLine({ challenge: c, state, stacked = false }: { challenge: ChallengeView; state: HighlightState; stacked?: boolean }) {
  const claim = c.claim;
  const row = "flex flex-wrap items-center gap-x-[9px] gap-y-1 text-xs leading-4 font-medium";

  if ((state === "claimed_by_me" || state === "claimed_by_other") && claim) {
    const mine = state === "claimed_by_me";
    const who = (
      <span className="flex items-center gap-[5px]">
        <Avatar src={claim.member.avatarUrl} login={claim.member.login} size={stacked ? 16 : 18} ring={mine} />
        {mine ? (
          <>
            <span className="font-semibold text-accent-text">Your claim</span>
            <span className="text-fg-muted">·</span>
            <span className="text-fg">you</span>
          </>
        ) : (
          <span className="text-fg">Claimed by {claim.member.login}</span>
        )}
      </span>
    );
    const left = claim.expiresAt && (
      <span className={`flex items-center gap-[5px] ${mine ? "text-accent-text" : "text-star-medium"}`}>
        <Icon name="clock" size={stacked ? 12 : 14} />
        <Countdown until={claim.expiresAt} />
      </span>
    );
    return stacked ? (
      <div className="flex flex-col gap-[3px] text-[11.5px]">
        {who}
        {left}
      </div>
    ) : (
      <div className={row}>
        {who}
        {left && (
          <>
            <Dot />
            {left}
          </>
        )}
      </div>
    );
  }

  if (state === "pr_open") {
    return (
      <div className={row}>
        <span className="flex items-center gap-[9px] text-accent-text">
          <Icon name="pull-request" size={14} />
          PR open
        </span>
        {claim && (
          <>
            <Dot />
            <span className="flex items-center gap-[5px] text-fg">
              <Avatar src={claim.member.avatarUrl} login={claim.member.login} size={18} />
              {claim.member.login}
            </span>
            {claim.prNumber && <span className="font-mono text-accent-text">#{claim.prNumber}</span>}
          </>
        )}
      </div>
    );
  }

  if (state === "merged") {
    return (
      <div className={`${row} text-star-merge`}>
        <Icon name="merge" size={14} />
        Merged{claim?.prNumber ? ` · #${claim.prNumber}` : ""}
      </div>
    );
  }

  if (state === "backlog") {
    return (
      <div className={`${row} text-fg-muted`}>
        <span className="flex items-center gap-[9px]">
          <Icon name="archive" size={14} />
          Backlog
        </span>
        {c.autoMerge && <AutoMerge />}
      </div>
    );
  }

  // today (and anything else unclaimed)
  return (
    <div className={row}>
      {c.autoMerge && <AutoMerge />}
      <span className="flex items-center gap-1 rounded-full bg-accent-surface px-[7px] py-0.5 text-[11px] leading-[14px] font-semibold text-accent-text">
        <span className="size-1 rounded-full bg-accent" />
        Today
      </span>
    </div>
  );
}

function AutoMerge() {
  return (
    <span className="flex items-center gap-[9px] text-fg-muted">
      <Icon name="merge" size={14} />
      Auto-merge enabled
    </span>
  );
}

// ---------- Difficulty overview (Today tab) ----------

const DIFFICULTY_ICON = { easy: "cap", medium: "crown", hard: "flame-hard" } as const;

/**
 * One of the three Easy / Medium / Hard summary cards.
 * `progress` (0–1) fills the ring; the caller decides what it measures.
 */
export function DifficultyCard({ difficulty, count, progress, progressLabel }: { difficulty: Difficulty; count: number; progress: number; progressLabel?: string }) {
  const tone = TONE[difficulty];
  const label = difficulty[0]!.toUpperCase() + difficulty.slice(1);
  return (
    <div className={`relative flex h-[85px] items-center justify-between overflow-hidden rounded-[18px] border bg-gradient-to-r to-surface px-4 ${tone.gradient}`}>
      <span aria-hidden className={`pointer-events-none absolute top-[-53px] right-[-1px] flex ${tone.text}`}>
        <Icon name="glow" size={188} />
      </span>
      <span aria-hidden className={`pointer-events-none absolute top-[-23px] right-[-8px] flex ${tone.text}`}>
        <Icon name="orbit" size={170} />
      </span>
      <span aria-hidden className={`pointer-events-none absolute top-[-36px] right-[-27px] flex ${tone.text}`}>
        <Icon name="orbit-outer" size={196} />
      </span>

      <div className="relative flex flex-col gap-0.5">
        <span className={`flex items-center gap-[7px] text-[13px] leading-[18px] font-semibold ${tone.text}`}>
          <span className={`size-1.5 rounded-full ${tone.bg}`} />
          {label}
        </span>
        <span className="flex items-baseline gap-[7px]">
          <span className="text-[32px] leading-[35px] font-bold tracking-[-1.4px] text-fg">{count}</span>
          <span className="text-xs leading-[17px] font-medium text-fg-muted">{count === 1 ? "issue" : "issues"}</span>
        </span>
      </div>

      <ProgressRing progress={progress} className={tone.text} label={progressLabel}>
        <Icon name={DIFFICULTY_ICON[difficulty]} size={23} />
      </ProgressRing>
    </div>
  );
}

/** Track + arc ring from the design, with the arc length driven by `progress`. */
function ProgressRing({ progress, className, label, children }: { progress: number; className: string; label?: string; children: ReactNode }) {
  const r = 26.23;
  const circumference = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  return (
    <span className={`relative flex size-[61px] shrink-0 items-center justify-center ${className}`} title={label}>
      <svg viewBox="0 0 61 61" width={61} height={61} className="absolute inset-0" aria-hidden>
        <circle cx="30.5" cy="30.5" r={r} className="fill-canvas" fillOpacity="0.5" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.44" />
        <circle cx="30.5" cy="30.5" r="20.74" fill="none" stroke="currentColor" strokeOpacity="0.1" strokeWidth="0.61" />
        {p > 0 && (
          <circle
            cx="30.5"
            cy="30.5"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.745"
            strokeLinecap="round"
            strokeDasharray={`${circumference * p} ${circumference}`}
            transform="rotate(-90 30.5 30.5)"
          />
        )}
      </svg>
      <span className="relative flex">{children}</span>
    </span>
  );
}
