/**
 * Shared frame for popup + side panel: theme root, sign-in gate, onboarding
 * gate (no season joined yet), header.
 */
import { useState, type ReactNode } from "react";
import { BrandMark, Button, Notice } from "@gitadvent/ui";
import { isMock } from "../api/client";
import { AppProvider } from "../hooks/app";
import { OnboardingView, needsOnboarding } from "./onboarding";
import { Loading } from "./views";

export function Shell({
  header,
  children,
  padding = "px-5 pt-5 pb-6",
  onCreateLeaderboard,
  skipOnboarding = false,
}: {
  header?: ReactNode;
  children: ReactNode;
  padding?: string;
  /** Onboarding's "Create a leaderboard" for maintainers: open the Manage tab's create form. */
  onCreateLeaderboard: () => void;
  /** The member chose Create: show the app (Manage) even though no season is joined yet. */
  skipOnboarding?: boolean;
}) {
  const mockBanner = isMock && <div className="bg-star-medium/20 px-3 py-0.5 text-center text-[10px] font-semibold text-star-medium">MOCK DATA</div>;
  return (
    <div className="ga-root relative flex min-h-full flex-col">
      <AppProvider>
        {({ ready, session, signIn, me }) =>
          !ready ? (
            <Loading />
          ) : !session ? (
            <SignIn signIn={signIn} />
          ) : needsOnboarding(me.data) && !skipOnboarding ? (
            <>
              {mockBanner}
              <main className={`flex-1 ${padding}`}>
                <OnboardingView onCreateSeason={onCreateLeaderboard} />
              </main>
            </>
          ) : (
            <>
              {header}
              {mockBanner}
              <main className={`flex-1 ${padding}`}>{children}</main>
            </>
          )
        }
      </AppProvider>
    </div>
  );
}

function SignIn({ signIn }: { signIn: () => Promise<string | null> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-10 text-center">
      <BrandMark size={48} />
      <div className="space-y-1.5">
        <p className="text-[10px] font-semibold tracking-[1.35px] text-accent uppercase">Advent of Code for your issues</p>
        <h1 className="text-[34px] leading-10 font-bold tracking-[-1.75px] text-fg">GitAdvent</h1>
        <p className="text-sm text-fg-muted">One challenge a day from your org's real issues. Claim it, open a PR, earn stars.</p>
      </div>
      <Button
        size="lg"
        className="w-full max-w-[280px]"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(await signIn());
          setBusy(false);
        }}
      >
        {busy ? "Signing in…" : "Sign in with GitHub"}
      </Button>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
