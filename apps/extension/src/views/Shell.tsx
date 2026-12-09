/**
 * Shared frame for popup + side panel: theme root, sign-in gate, header.
 */
import { useState, type ReactNode } from "react";
import { Button, Notice } from "@gitadvent/ui";
import { isMock } from "../api/client";
import { AppProvider } from "../hooks/app";
import { Loading } from "./views";

export function Shell({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <div className="ga-root flex min-h-full flex-col">
      <AppProvider>
        {({ ready, session, signIn }) =>
          !ready ? (
            <Loading />
          ) : !session ? (
            <SignIn signIn={signIn} />
          ) : (
            <>
              {header}
              {isMock && <div className="bg-star-medium/20 px-3 py-0.5 text-center text-[10px] font-semibold">MOCK DATA</div>}
              <main className="flex-1 p-3">{children}</main>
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
    <div className="flex flex-col items-center gap-3 p-6 text-center">
      <div className="text-3xl">🎄⭐</div>
      <h1 className="text-lg font-bold">GitAdvent</h1>
      <p className="text-sm text-fg-muted">One challenge a day from your org's real issues. Claim it, open a PR, earn stars.</p>
      <Button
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
