/**
 * Container: renders challenges with the claim / renew / release flow.
 * Used by the popup (compact) and the Today + Season tabs in Pro mode.
 */
import { useState } from "react";
import { claimBlockReason, highlightState, isClaimLive, type ChallengeView, type Season } from "@gitadvent/shared";
import { ChallengeCard, ClaimDialog, EmptyState, Notice } from "@gitadvent/ui";
import { api } from "../api/client";
import { openIssue, useApp } from "../hooks/app";
import { useAction } from "../hooks/data";

export function ChallengeList({
  challenges,
  season,
  todayDayNumber,
  compact = false,
  empty = "Nothing here yet.",
}: {
  challenges: ChallengeView[];
  season: Season;
  todayDayNumber: number | null;
  compact?: boolean;
  empty?: string;
}) {
  const { me } = useApp();
  const action = useAction();
  const [claiming, setClaiming] = useState<ChallengeView | null>(null);
  const now = new Date();
  const viewerId = me.data?.member.id ?? null;
  const liveClaims = (me.data?.activeClaims ?? []).filter((c) => c.claim && isClaimLive(c.claim, now));

  if (challenges.length === 0) return <EmptyState>{empty}</EmptyState>;

  return (
    <div className="flex flex-col gap-2.5">
      {action.error && !claiming && <Notice tone="error">{action.error}</Notice>}
      {challenges.map((c) => {
        const state = highlightState(c, viewerId, todayDayNumber, now);
        if (!state) return null;
        if (claiming?.id === c.id) {
          return (
            <ClaimDialog
              key={c.id}
              challenge={c}
              defaults={season.defaults}
              timezone={season.timezone}
              busy={action.busy}
              error={action.error}
              onCancel={() => {
                setClaiming(null);
                action.clearError();
              }}
              onConfirm={async (comment) => {
                const ok = await action.run(() => api.claim(c.id, { comment }));
                if (ok) {
                  setClaiming(null);
                  openIssue(c);
                }
              }}
            />
          );
        }
        return (
          <ChallengeCard
            key={c.id}
            challenge={c}
            state={state}
            compact={compact}
            busy={action.busy}
            myStars={(me.data?.stars ?? []).filter((s) => s.challengeId === c.id).map((s) => s.kind)}
            blockReason={claimBlockReason({ challenge: c, memberLiveClaims: liveClaims, now })}
            onOpen={() => openIssue(c)}
            onClaim={() => {
              action.clearError();
              setClaiming(c);
            }}
            onRenew={() => c.claim && void action.run(() => api.renew(c.claim!.id))}
            onRelease={() => c.claim && void action.run(() => api.release(c.claim!.id))}
          />
        );
      })}
    </div>
  );
}
