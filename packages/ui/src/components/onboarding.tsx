import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { BrandMark } from "./navigation";
import { Button } from "./primitives";

// ---------- Join with a code ----------

/**
 * Invite-code input + Join button. Shows the API's error inline (invalid or
 * ended codes). The code is sent as typed; the API normalizes it.
 */
export function JoinLeaderboardForm({
  busy = false,
  error,
  onJoin,
  onCancel,
}: {
  busy?: boolean;
  error?: string | null;
  onJoin: (code: string) => void;
  /** Shows a Cancel button (e.g. when opened from the profile). */
  onCancel?: () => void;
}) {
  const [code, setCode] = useState("");
  const empty = code.trim() === "";
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!empty) onJoin(code);
      }}
    >
      <div className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="XXXX-XXXX"
          aria-label="Invite code"
          aria-invalid={!!error}
          autoComplete="off"
          spellCheck={false}
          maxLength={14}
          className={`h-[34px] min-w-0 flex-1 rounded-[9px] border bg-canvas px-3 font-mono text-sm tracking-[2px] text-fg uppercase placeholder:tracking-[2px] placeholder:text-fg-subtle focus:outline-none ${
            error ? "border-danger/60" : "border-border-strong focus:border-accent/60"
          }`}
        />
        <Button type="submit" disabled={busy || empty}>
          {busy ? "Joining…" : "Join"}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

// ---------- Onboarding ----------

function ChoiceCard({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 shadow-[0_3px_8px_rgb(0_0_0/0.2)]">
      <h2 className="flex items-center gap-2 text-base leading-6 font-bold tracking-[-0.3px] text-fg">
        <span className="inline-flex size-7 items-center justify-center rounded-[8px] bg-accent-surface text-accent-text">
          <Icon name={icon} size={15} />
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * First screen after sign-in for a member who hasn't joined any season:
 * join one with its invite code, or create one (maintainers) / add a project.
 */
export function OnboardingScreen({
  login,
  joinBusy,
  joinError,
  onJoin,
  canCreate,
  onCreate,
  installHint = false,
}: {
  login?: string;
  joinBusy?: boolean;
  joinError?: string | null;
  onJoin: (code: string) => void;
  /** The member maintains an installed org: Create opens the Manage tab's form. Otherwise it starts the GitHub App install. */
  canCreate: boolean;
  onCreate: () => void;
  /** After the install page was opened: explain the next step. */
  installHint?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col items-center gap-3 pt-2 text-center">
        <BrandMark size={44} />
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold tracking-[1.35px] text-accent uppercase">{login ? `Welcome, ${login}` : "Welcome"}</p>
          <h1 className="text-[28px] leading-9 font-bold tracking-[-1.2px] text-fg">Pick your leaderboard</h1>
          <p className="text-xs leading-[18px] text-fg-muted">
            Seasons are private, like Advent of Code leaderboards. Only members claim issues and earn a spot on the board.
          </p>
        </div>
      </header>

      <ChoiceCard icon="trophy" title="Join a leaderboard">
        <p className="text-xs text-fg-muted">Enter the 8-character code your maintainer shared.</p>
        <JoinLeaderboardForm busy={joinBusy} error={joinError} onJoin={onJoin} />
      </ChoiceCard>

      <div className="flex items-center gap-3 text-[10px] font-semibold tracking-[1.1px] text-fg-subtle uppercase">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>

      <ChoiceCard icon="branch" title="Create a leaderboard">
        <p className="text-xs text-fg-muted">
          {canCreate
            ? "Start a season on your repos and share its invite code with your members."
            : "Install the GitAdvent GitHub App on your account or org and pick the repos. Then come back here to start a season."}
        </p>
        {installHint && !canCreate && (
          <p className="rounded-[10px] border border-border bg-canvas px-3 py-2 text-xs text-fg-muted">
            Finished installing? It can take a minute to show up here. Reopen GitAdvent to refresh.
          </p>
        )}
        <Button variant="secondary" className="self-start" onClick={onCreate}>
          {canCreate ? "Start a season" : "Add your project"}
        </Button>
      </ChoiceCard>
    </div>
  );
}

// ---------- Invite code (maintainers) ----------

/**
 * The season's invite code with Copy, and (for maintainers) Regenerate behind
 * an inline confirmation. `created` makes it the big "share this" card shown
 * right after a season is created.
 */
export function InviteCodeCard({
  code,
  seasonName,
  copied = false,
  onCopy,
  onRegenerate,
  busy = false,
  created = false,
}: {
  /** "XXXX-XXXX" */
  code: string;
  seasonName: string;
  copied?: boolean;
  onCopy: () => void;
  onRegenerate?: () => void;
  busy?: boolean;
  created?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <section
      className={`flex flex-col gap-2.5 rounded-card border bg-gradient-to-r from-accent-surface to-surface p-3.5 ${
        created ? "border-accent/60 shadow-[0_3px_12px_rgb(0_0_0/0.3)]" : "border-border-strong"
      }`}
    >
      <div className="flex flex-col gap-0.5">
        <p className="text-[10px] font-semibold tracking-[1.1px] text-accent uppercase">{created ? "Season created · share this code" : "Invite code"}</p>
        <p className="truncate text-xs text-fg-muted">{seasonName}</p>
      </div>
      <div className="flex items-center justify-between gap-3">
        <code className={`font-mono font-bold text-accent-text ${created ? "text-[30px] tracking-[4px]" : "text-[22px] tracking-[3px]"}`}>{code}</code>
        <Button variant={copied ? "secondary" : "primary"} size="sm" onClick={onCopy} aria-live="polite">
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="text-xs text-fg-muted">Members enter this code in GitAdvent to join. Only members can claim issues and appear on the leaderboard.</p>
      {onRegenerate &&
        (confirming ? (
          <div className="flex flex-col gap-2 rounded-[10px] border border-border-strong bg-canvas p-2.5">
            <p className="text-xs text-fg">Regenerate the code? The current code stops working right away. Members who already joined stay in.</p>
            <div className="flex gap-2">
              <Button
                variant="danger"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setConfirming(false);
                  onRegenerate();
                }}
              >
                Regenerate
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                Keep this code
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="ghost" size="sm" className="self-start" icon="cycle" disabled={busy} onClick={() => setConfirming(true)}>
            Regenerate code
          </Button>
        ))}
    </section>
  );
}
