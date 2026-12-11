/**
 * Small building blocks. Presentational only: props in, callbacks out.
 * No data fetching, no chrome.* APIs — those live in apps/extension.
 */
import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { formatRemaining, starColorKey, type ChallengeType, type Difficulty, type StarKind, type Track } from "@gitadvent/shared";
import { Icon, type IconName } from "./icons";

// ---------- Difficulty tones ----------

export type Tone = Difficulty | "season";

/** Token classes per difficulty (season uses the brand pink). */
export const TONE: Record<Tone, { text: string; bg: string; soft: string; border: string; strip: string; gradient: string }> = {
  easy: {
    text: "text-star-easy",
    bg: "bg-star-easy",
    soft: "bg-star-easy/15",
    border: "border-star-easy/70",
    strip: "bg-star-easy",
    gradient: "from-star-easy/10 border-star-easy/25",
  },
  medium: {
    text: "text-star-medium",
    bg: "bg-star-medium",
    soft: "bg-star-medium/15",
    border: "border-star-medium/70",
    strip: "bg-star-medium",
    gradient: "from-star-medium/12 border-star-medium/25",
  },
  hard: {
    text: "text-star-hard",
    bg: "bg-star-hard",
    soft: "bg-star-hard/15",
    border: "border-star-hard/70",
    strip: "bg-star-hard",
    gradient: "from-star-hard/12 border-star-hard/25",
  },
  season: {
    text: "text-accent-text",
    bg: "bg-accent",
    soft: "bg-accent/20",
    border: "border-accent/60",
    strip: "bg-accent",
    gradient: "from-accent/12 border-accent/25",
  },
};

export function toneOf(type: ChallengeType, difficulty: Difficulty | null): Tone {
  return type === "season" ? "season" : (difficulty ?? "easy");
}

export function toneLabel(tone: Tone): string {
  return tone[0]!.toUpperCase() + tone.slice(1);
}

// ---------- Button ----------

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline";
  size?: "sm" | "md" | "lg";
  /** For variant="outline": the difficulty color of the button. */
  tone?: Tone;
  icon?: IconName;
};

const BUTTON_VARIANTS = {
  primary: "bg-accent-soft text-accent-fg font-bold hover:brightness-105",
  secondary: "bg-surface-2 text-accent-text border border-border-strong hover:brightness-125",
  ghost: "text-fg-muted hover:bg-surface-2 hover:text-fg",
  danger: "bg-surface-2 text-danger border border-border-strong hover:brightness-125",
  outline: "border",
};

const BUTTON_SIZES = {
  sm: "min-h-[29px] px-[9px] text-[11.5px] rounded-[8px]",
  md: "h-[34px] px-3 text-[13px] rounded-[9px]",
  lg: "h-11 px-4 text-xs rounded-[14px]",
};

export function Button({ variant = "primary", size = "md", tone = "easy", icon, className = "", children, ...rest }: ButtonProps) {
  const toned = variant === "outline" ? `${TONE[tone].text} ${TONE[tone].border} ${TONE[tone].soft} hover:brightness-125` : "";
  return (
    <button
      className={`inline-flex items-center justify-center gap-1.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_SIZES[size]} ${BUTTON_VARIANTS[variant]} ${toned} ${className}`}
      {...rest}
    >
      {icon && <Icon name={icon} size={size === "lg" ? 16 : 12} />}
      {children}
    </button>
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
  const label = `${track} ${kind} star${empty ? " (not earned)" : ""}`;
  return empty ? (
    <Icon name="star-empty" size={size} className="text-fg-subtle" label={label} />
  ) : (
    <Icon name="star" size={size} className={STAR_CLASS[starColorKey(track, kind)]} label={label} />
  );
}

/** The two star slots of one challenge: PR star then merge star. */
export function StarPair({ track, earned, size = 15, gap = "gap-[7px]" }: { track: Track; earned: StarKind[]; size?: number; gap?: string }) {
  return (
    <span className={`inline-flex items-center ${gap}`}>
      <StarIcon track={track} kind="pr" size={size} empty={!earned.includes("pr")} />
      <StarIcon track={track} kind="merge" size={size} empty={!earned.includes("merge")} />
    </span>
  );
}

// ---------- Tags ----------

export function DifficultyTag({ type, difficulty, size = "md" }: { type: ChallengeType; difficulty: Difficulty | null; size?: "sm" | "md" }) {
  const tone = toneOf(type, difficulty);
  const sizing = size === "sm" ? "px-[7px] py-[3px] text-[10.5px] leading-[13px]" : "px-[9px] py-[3px] text-[11px] leading-4";
  return <span className={`inline-flex shrink-0 items-center rounded-full font-semibold ${sizing} ${TONE[tone].soft} ${TONE[tone].text}`}>{toneLabel(tone)}</span>;
}

/** Small rounded label, e.g. the "Dec 7 | Day 4" chip next to a page title. */
export function Chip({ icon, children, className = "" }: { icon?: IconName; children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[7px] border border-border-strong bg-accent-surface px-[9px] py-[5px] text-[11px] font-semibold leading-[15px] text-accent-text ${className}`}
    >
      {icon && <Icon name={icon} size={13} />}
      {children}
    </span>
  );
}

/** Rounded counter pill, e.g. "5 issues" next to a heading. */
export function Pill({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-2 px-2 py-[3px] font-mono text-[11px] leading-4 text-accent-text ${className}`}>
      {children}
    </span>
  );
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
    <time dateTime={until} className={`tabular-nums ${urgent ? "text-danger" : ""} ${className}`}>
      {formatRemaining(ms)}
    </time>
  );
}

// ---------- Layout bits ----------

/** Segmented control (the leaderboard track switcher). */
export function Tabs<T extends string>({ tabs, active, onChange }: { tabs: { id: T; label: ReactNode }[]; active: T; onChange: (id: T) => void }) {
  return (
    <div role="tablist" className="flex h-11 w-full gap-1 overflow-x-auto rounded-card border border-border bg-surface p-1">
      {tabs.map((t) => {
        const selected = t.id === active;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(t.id)}
            className={`relative flex min-w-fit flex-1 items-center justify-center rounded-[10px] px-2 text-xs whitespace-nowrap transition ${
              selected
                ? "border border-accent/50 bg-gradient-to-r from-accent/30 to-accent/15 font-semibold text-fg"
                : "font-medium text-fg-muted hover:text-fg"
            }`}
          >
            {t.label}
            {selected && <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-[1px] bg-accent shadow-[0_0_7px] shadow-accent/60" />}
          </button>
        );
      })}
    </div>
  );
}

/** Page title block: "GITADVENT / WORKSPACE" eyebrow, big title, optional subtitle and chip. */
export function PageHeader({ title, subtitle, aside, eyebrow = "GitAdvent  /  Workspace" }: { title: ReactNode; subtitle?: ReactNode; aside?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="flex flex-col gap-[3px]">
      <p className="text-[10px] font-semibold leading-[15px] tracking-[1.35px] whitespace-pre text-accent uppercase">{eyebrow}</p>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[34px] leading-10 font-bold tracking-[-1.75px] text-fg">{title}</h1>
        {aside}
      </div>
      {subtitle && <p className="text-xs leading-[18px] text-fg-muted">{subtitle}</p>}
    </header>
  );
}

export function Section({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[10px] leading-4 font-semibold tracking-[1.1px] text-fg-muted uppercase">{title}</h2>
        {aside && <span className="text-[11px] font-medium text-fg-muted">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-card border border-dashed border-border p-4 text-center text-sm text-fg-muted">{children}</p>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error"; children: ReactNode }) {
  const style = tone === "error" ? "border-danger/40 bg-danger/10 text-danger" : "border-border bg-surface text-fg-muted";
  return <div className={`rounded-[10px] border px-3 py-2 text-xs ${style}`}>{children}</div>;
}

export function Avatar({ src, login, size = 20, ring = false }: { src: string; login: string; size?: number; ring?: boolean }) {
  return (
    <img
      src={src}
      alt={login}
      width={size}
      height={size}
      className={`inline-block shrink-0 rounded-full object-cover ${ring ? "border border-accent/70" : ""}`}
      style={{ width: size, height: size }}
    />
  );
}

/** Two-letter avatar (the leaderboard uses these instead of photos). */
export function InitialsAvatar({ login, size = 34 }: { login: string; size?: number }) {
  const parts = login.split(/[-_.\s]+/).filter(Boolean);
  const initials = (parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : login.slice(0, 2)).toUpperCase();
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full border border-accent-text/20 bg-accent-surface text-[10px] font-bold tracking-[0.25px] text-accent-text"
      style={{ width: size, height: size }}
    >
      {initials}
    </span>
  );
}
