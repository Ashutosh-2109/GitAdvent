import { useState } from "react";
import { CUSTOM_COMMENT_MAX, buildClaimComment, claimWindow, type ChallengeView, type SeasonDefaults } from "@gitadvent/shared";
import { Button, DifficultyTag } from "./primitives";

export type ClaimDialogProps = {
  challenge: ChallengeView;
  defaults: SeasonDefaults;
  timezone: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: (customComment: string | undefined) => void;
  onCancel: () => void;
};

/**
 * Confirms a claim and lets the member pick the default or a custom comment.
 * The preview shows exactly what will be posted on GitHub, footer included.
 */
export function ClaimDialog({ challenge, defaults, timezone, busy, error, onConfirm, onCancel }: ClaimDialogProps) {
  const [mode, setMode] = useState<"default" | "custom">("default");
  const [text, setText] = useState("");
  const custom = mode === "custom" ? text.trim() || undefined : undefined;
  const { expiresAt } = claimWindow(challenge, defaults, new Date());
  const preview = previewOf(buildClaimComment({ type: challenge.type, expiresAt, timezone, custom }));

  return (
    <div className="space-y-3 rounded-[20px] border border-border-strong bg-surface p-4 shadow-[0_3px_8px_rgb(0_0_0/0.2)]">
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-xs">
          <DifficultyTag type={challenge.type} difficulty={challenge.difficulty} />
          <span className="truncate font-mono text-fg-muted">{challenge.repo}</span>
          <span className="font-mono text-accent-text">#{challenge.issueNumber}</span>
        </div>
        <h3 className="text-base leading-snug font-semibold text-fg">Claim “{challenge.title}”</h3>
        <p className="text-xs text-fg-muted">
          A comment is posted from your GitHub account so everyone can see it's taken.
          {challenge.type === "season" && " Season claims must be renewed every day."}
        </p>
      </div>

      <div className="flex gap-3 text-sm">
        {(["default", "custom"] as const).map((m) => (
          <label key={m} className="flex items-center gap-1.5 text-fg">
            <input type="radio" name="comment-mode" className="accent-accent" checked={mode === m} onChange={() => setMode(m)} />
            {m === "default" ? "Default comment" : "Write my own"}
          </label>
        ))}
      </div>

      {mode === "custom" && (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={CUSTOM_COMMENT_MAX}
          rows={3}
          placeholder="e.g. I'll start with the API layer and open a draft PR tonight."
          className="w-full rounded-[10px] border border-border bg-canvas p-2 text-sm text-fg placeholder:text-fg-subtle focus:border-accent/60 focus:outline-none"
        />
      )}

      <div className="space-y-1 rounded-[10px] border border-border bg-canvas p-2.5 text-xs text-fg">
        <p className="whitespace-pre-wrap">{preview.body}</p>
        <p className="border-t border-border pt-1 text-[11px] text-fg-muted">{preview.footer}</p>
      </div>

      {error && <p className="text-xs text-danger">{error}</p>}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button onClick={() => onConfirm(custom)} disabled={busy}>
          {busy ? "Claiming…" : "Claim issue"}
        </Button>
      </div>
    </div>
  );
}

/** Plain-text view of the markdown we post (drops the marker, <sub> and **). */
function previewOf(markdown: string) {
  const [body = "", footer = ""] = markdown.split("\n").slice(1).join("\n").split("\n\n---\n");
  return { body, footer: footer.replace(/<\/?sub>|\*\*/g, "") };
}
