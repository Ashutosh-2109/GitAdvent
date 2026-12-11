/**
 * Onboarding container: shown after sign-in while the member hasn't joined
 * any season. Join with an invite code, or create a leaderboard: maintainers
 * go to the Manage tab's form, everyone else to the GitHub App install.
 */
import { useState } from "react";
import { OnboardingScreen } from "@gitadvent/ui";
import type { MeResponse } from "@gitadvent/shared";
import { useApp } from "../hooks/app";
import { useJoinSeason } from "../hooks/membership";
import { openInstallPage } from "../install";

/** True once /me says the member joined nothing (an old cached /me without the field never counts). */
export function needsOnboarding(me: MeResponse | undefined): boolean {
  return !!me && Array.isArray(me.joinedSeasons) && me.joinedSeasons.length === 0;
}

export function OnboardingView({ onCreateSeason }: { onCreateSeason: () => void }) {
  const { me } = useApp();
  const { join, busy, error } = useJoinSeason();
  const [installOpened, setInstallOpened] = useState(false);
  const canCreate = (me.data?.maintainerOf.length ?? 0) > 0;

  return (
    <OnboardingScreen
      login={me.data?.member.login}
      joinBusy={busy}
      joinError={error}
      onJoin={(code) => void join(code)}
      canCreate={canCreate}
      installHint={installOpened}
      onCreate={() => {
        if (canCreate) return onCreateSeason();
        openInstallPage();
        setInstallOpened(true);
      }}
    />
  );
}
