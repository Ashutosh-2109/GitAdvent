/**
 * Small building blocks. Presentational only: props in, callbacks out.
 * No data fetching, no chrome.* APIs — those live in apps/extension.
 */
import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { formatRemaining, starColorKey, type ChallengeType, type Difficulty, type StarKind, type Track } from "@gitadvent/shared";

// ---------- Button ----------

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
};

const BUTTON_VARIANTS = {
  primary: "bg-accent text-accent-fg hover:brightness-110",
  secondary: "bg-surface-2 text-fg border border-border hover:brightness-95",
  ghost: "text-fg-muted hover:bg-surface-2 hover:text-fg",
  danger: "text-danger border border-border hover:bg-surface-2",
};

export function Button({ variant = "primary", size = "md", className = "", ...rest }: ButtonProps) {
  const sizing = size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-sm";
  return (
    <button
      className={`inline-flex items-center justify-center gap-1.5 rounded-md font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${sizing} ${BUTTON_VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}

// ---------- Stars ----------

const STAR_CLASS = {
  easy: "text-star-easy",
  medium: "text-star-medium",
  hard: "text-star-hard",
  merge: "text-star-merge",
  "season-pr": "text-star-season-pr",
  "season-merge": "text-star-season-merge",
} as const;

export function StarIcon({ track, kind, size = 16, empty = false }: { track: Track; kind: StarKind; size?: number; empty?: boolean }) {
  const color = empty ? "text-border" : STAR_CLASS[starColorKey(track, kind)];
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} className={`inline-block shrink-0 ${color}`} aria-label={`${track} ${kind} star`}>
      <path
        fill="currentColor"
        d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z"
      />
    </svg>
  );
}

/** The two star slots of one challenge: PR star then merge star. */
export function StarPair({ track, earned, size }: { track: Track; earned: StarKind[]; size?: number }) {
  return (
    <span className="inline-flex gap-0.5">
      <StarIcon track={track} kind="pr" size={size} empty={!earned.includes("pr")} />
      <StarIcon track={track} kind="merge" size={size} empty={!earned.includes("merge")} />
    </span>
  );
}

// ---------- Tags ----------

const DIFFICULTY_STYLE: Record<Difficulty | "season", string> = {
  easy: "bg-star-easy/15 text-star-easy",
  medium: "bg-star-medium/15 text-star-medium",
  hard: "bg-star-hard/15 text-star-hard",
  season: "bg-star-season-pr/15 text-star-season-pr",
};

export function DifficultyTag({ type, difficulty }: { type: ChallengeType; difficulty: Difficulty | null }) {
  const key = type === "season" ? "season" : (difficulty ?? "easy");
  const label = type === "season" ? "Season" : key[0]!.toUpperCase() + key.slice(1);
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${DIFFICULTY_STYLE[key]}`}>{label}</span>;
}

// ---------- Countdown ----------

/** Re-renders every second. The only state here is the clock. */
export function useNow(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function Countdown({ until, className = "" }: { until: string; className?: string }) {
  const now = useNow();
  const ms = Date.parse(until) - now.getTime();
  const urgent = ms < 30 * 60_000;
  return (
    <time dateTime={until} className={`font-mono tabular-nums ${urgent ? "text-danger" : ""} ${className}`}>
      {formatRemaining(ms)}
    </time>
  );
}

// ---------- Layout bits ----------

export function Tabs<T extends string>({ tabs, active, onChange }: { tabs: { id: T; label: ReactNode }[]; active: T; onChange: (id: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={t.id === active}
          onClick={() => onChange(t.id)}
          className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm ${
            t.id === active ? "border-accent font-semibold text-fg" : "border-transparent text-fg-muted hover:text-fg"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Section({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-card border border-dashed border-border p-4 text-center text-sm text-fg-muted">{children}</p>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error"; children: ReactNode }) {
  const style = tone === "error" ? "border-danger/40 text-danger" : "border-border text-fg-muted";
  return <div className={`rounded-card border px-3 py-2 text-sm ${style}`}>{children}</div>;
}

export function Avatar({ src, login, size = 20 }: { src: string; login: string; size?: number }) {
  return <img src={src} alt={login} width={size} height={size} className="inline-block rounded-full" />;
}
