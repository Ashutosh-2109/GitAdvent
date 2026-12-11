import { useState, type ReactNode, type SelectHTMLAttributes } from "react";
import type { ChallengePatch, ChallengeView, Difficulty } from "@gitadvent/shared";
import { isClaimLive } from "@gitadvent/shared";
import { Icon } from "./icons";
import { TONE } from "./primitives";

/** "WINTER SEASON 2026 · 10 DAYS LEFT · UNLOCKS 00:00" strip above the table. */
export function SeasonBanner({ name, daysLeft, unlockTime }: { name: string; daysLeft: number | null; unlockTime: string }) {
  return (
    <div className="flex h-8 items-center justify-between gap-2 rounded-[11px] border border-border-strong bg-gradient-to-r from-accent-surface to-surface px-[11px] text-[9px] leading-[15px] uppercase">
      <span className="flex min-w-0 items-center gap-[7px] font-semibold tracking-[0.55px] text-accent-text">
        <Icon name="calendar" size={12} />
        <span className="truncate">{name}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 font-medium tracking-[0.32px] text-fg-muted">
        <Icon name="clock" size={11} className="text-accent-text" />
        {daysLeft === null ? "Not started" : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`} · unlocks {unlockTime}
      </span>
    </div>
  );
}

/** Claimed, in review or merged: rescheduling would pull the issue out from under someone. */
export function isScheduleLocked(c: ChallengeView, now: Date): boolean {
  return c.status === "pr_open" || c.status === "merged" || (!!c.claim && isClaimLive(c.claim, now));
}

/**
 * Maintainer view of everything scheduled (including hidden days).
 * Inline edits call onChange with a ChallengePatch.
 */
export function ScheduleTable({
  challenges,
  lengthDays,
  now = new Date(),
  onChange,
  onRemove,
  onOpen,
}: {
  challenges: ChallengeView[];
  lengthDays: number;
  now?: Date;
  onChange: (id: string, patch: ChallengePatch) => void;
  onRemove: (id: string) => void;
  onOpen?: (c: ChallengeView) => void;
}) {
  const [menu, setMenu] = useState<string | null>(null);
  const sorted = [...challenges].sort(
    (a, b) => Number(a.type === "season") - Number(b.type === "season") || (a.dayNumber ?? 99) - (b.dayNumber ?? 99) || a.unlockAt.localeCompare(b.unlockAt),
  );
  const head = "text-[8.5px] leading-[14px] font-semibold tracking-[0.52px] text-fg-muted";

  return (
    <div className="overflow-hidden rounded-[16px] border border-border bg-surface shadow-[0_0_22px_rgb(173_57_121/0.11),0_9px_22px_rgb(0_0_0/0.3)]">
      <div className="flex h-7 items-center gap-2 bg-accent-surface px-3">
        <span className={`flex-1 ${head}`}>ISSUE</span>
        <span className={`w-[59px] ${head}`}>DAY</span>
        <span className={`w-[78px] ${head}`}>DIFFICULTY</span>
        <span className={`w-[46px] text-center ${head}`}>ACTIONS</span>
      </div>

      <ul className="divide-y divide-border border-t border-border">
        {sorted.map((c) => {
          const locked = isScheduleLocked(c, now);
          const hidden = Date.parse(c.unlockAt) > now.getTime();
          const season = c.type === "season";
          const strip = season ? TONE.season.strip : c.difficulty ? TONE[c.difficulty].strip : "bg-border-strong";
          return (
            <li key={c.id} className={`relative flex min-h-[46px] items-center gap-2 px-3 py-[2.5px] ${locked ? "bg-canvas/40" : ""}`}>
              <span aria-hidden className={`absolute top-1/2 left-0 h-6 w-0.5 -translate-y-1/2 rounded-[1px] ${locked ? "bg-border-strong" : strip}`} />

              <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-1">
                <button
                  onClick={() => onOpen?.(c)}
                  title={c.title}
                  className={`line-clamp-2 text-left text-[11.5px] leading-[13.5px] font-semibold hover:underline ${locked ? "text-fg-muted" : "text-fg"}`}
                >
                  {c.title}
                </button>
                <span className="flex items-center gap-1.5 text-[9px] leading-[13px] font-medium text-fg-muted">
                  #{c.issueNumber}
                  {locked && <Tag>Locked</Tag>}
                  {season && <Tag accent>Season</Tag>}
                  {hidden && !locked && <Tag>Upcoming</Tag>}
                  {c.autoMerge && <Icon name="merge" size={10} label="Auto-merge on" />}
                </span>
              </div>

              <Select
                className="w-[59px]"
                locked={locked}
                disabled={locked || season}
                value={season ? "" : String(c.dayNumber ?? "")}
                onChange={(e) => onChange(c.id, { dayNumber: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">—</option>
                {Array.from({ length: lengthDays }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Day {i + 1}
                  </option>
                ))}
              </Select>

              <Select
                className="w-[78px]"
                locked={locked}
                disabled={locked || season}
                value={season ? "" : (c.difficulty ?? "")}
                tone={!season && c.difficulty ? c.difficulty : undefined}
                onChange={(e) => onChange(c.id, { difficulty: (e.target.value || null) as Difficulty | null })}
              >
                <option value="">—</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </Select>

              <span className="relative flex w-[46px] justify-center">
                {locked ? (
                  <span title="Claimed or in review — can't be changed" className="flex size-[27px] items-center justify-center rounded-[8px] border border-border bg-surface-2 text-fg-subtle">
                    <Icon name="lock" size={14} />
                  </span>
                ) : (
                  <>
                    <button
                      aria-label={`Actions for #${c.issueNumber}`}
                      aria-expanded={menu === c.id}
                      onClick={() => setMenu(menu === c.id ? null : c.id)}
                      className="flex size-[27px] items-center justify-center rounded-[8px] border border-border-strong/70 bg-surface-2 text-fg-muted hover:text-fg"
                    >
                      <Icon name="more" size={14} />
                    </button>
                    {menu === c.id && (
                      <div className="absolute top-8 right-0 z-10 flex w-40 flex-col overflow-hidden rounded-[10px] border border-border-strong bg-chrome py-1 text-left text-[11px] shadow-[0_8px_20px_rgb(0_0_0/0.4)]">
                        <MenuItem
                          onClick={() => {
                            setMenu(null);
                            onOpen?.(c);
                          }}
                        >
                          Open on GitHub
                        </MenuItem>
                        <MenuItem
                          onClick={() => {
                            setMenu(null);
                            onChange(c.id, { autoMerge: !c.autoMerge });
                          }}
                        >
                          {c.autoMerge ? "Turn auto-merge off" : "Turn auto-merge on"}
                        </MenuItem>
                        <MenuItem
                          danger
                          onClick={() => {
                            setMenu(null);
                            onRemove(c.id);
                          }}
                        >
                          Unschedule
                        </MenuItem>
                      </div>
                    )}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="flex h-7 items-center justify-between gap-2 border-t border-border bg-accent-surface/70 px-3">
        <span className="text-[9px] leading-[14px] font-medium whitespace-pre text-fg-muted">{"—  Value not provided"}</span>
        <span className="flex items-center gap-2">
          {(["easy", "medium", "hard"] as const).map((d) => (
            <span key={d} className={`flex h-[18px] items-center gap-1 rounded-[6px] border border-current/30 px-1.5 text-[8.5px] leading-3 font-semibold ${TONE[d].text} ${TONE[d].soft}`}>
              <span className={`size-1 rounded-[2px] ${TONE[d].bg}`} />
              {d[0]!.toUpperCase() + d.slice(1)}
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}

function Tag({ children, accent = false }: { children: ReactNode; accent?: boolean }) {
  return (
    <span
      className={`flex h-3.5 items-center rounded-[5px] border px-1.5 text-[8.5px] leading-3 font-semibold ${
        accent ? "border-accent/40 bg-accent-surface text-accent-text" : "border-border-strong/70 bg-surface-2 text-fg-muted"
      }`}
    >
      {children}
    </span>
  );
}

function Select({
  locked,
  tone,
  className = "",
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { locked: boolean; tone?: Difficulty }) {
  return (
    <span className={`relative flex h-[26px] shrink-0 ${className}`}>
      <select
        {...rest}
        className={`h-full w-full appearance-none rounded-[8px] border pr-5 pl-[7px] text-[10px] font-medium disabled:cursor-not-allowed ${
          locked ? "border-border bg-surface text-fg-subtle" : "border-border-strong/70 bg-surface-2 text-fg-muted"
        } ${tone ? `${TONE[tone].text} font-semibold` : ""}`}
      >
        {children}
      </select>
      <Icon name={locked ? "lock" : "chevron"} size={11} className="pointer-events-none absolute top-1/2 right-[7px] -translate-y-1/2 text-fg-subtle" />
    </span>
  );
}

function MenuItem({ children, danger = false, onClick }: { children: ReactNode; danger?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`px-3 py-1.5 text-left hover:bg-surface-2 ${danger ? "text-danger" : "text-fg"}`}>
      {children}
    </button>
  );
}
