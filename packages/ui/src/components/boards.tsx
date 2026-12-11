import type { CalendarDay, ChallengeView, Difficulty, LeaderboardRow, LeaderboardTrack, Member, Star, Streak } from "@gitadvent/shared";
import { starColorKey } from "@gitadvent/shared";
import { Icon } from "./icons";
import { Avatar, InitialsAvatar, StarIcon, Tabs, TONE, toneOf } from "./primitives";

// ---------- Profile (Me tab) ----------

type StarColor = ReturnType<typeof starColorKey>;

/** The six star colors, with the track/kind that draws each one. */
const STAR_KINDS: { color: StarColor; track: Star["track"]; kind: Star["kind"]; label: string; border: string }[] = [
  { color: "easy", track: "easy", kind: "pr", label: "Easy PR", border: "border-star-easy/25" },
  { color: "medium", track: "medium", kind: "pr", label: "Medium PR", border: "border-star-medium/25" },
  { color: "hard", track: "hard", kind: "pr", label: "Hard PR", border: "border-star-hard/25" },
  { color: "merge", track: "easy", kind: "merge", label: "Merged", border: "border-star-merge/25" },
  { color: "season-pr", track: "season", kind: "pr", label: "Season PR", border: "border-star-season-pr/25" },
  { color: "season-merge", track: "season", kind: "merge", label: "Season merge", border: "border-star-season-merge/25" },
];

export function ProfileHeader({ member, stars, streak }: { member: Member; stars: Star[]; streak: Streak }) {
  return (
    <div className="flex items-center gap-[13px] rounded-[20px] border border-border-strong bg-gradient-to-r from-accent-surface to-surface p-[18px] shadow-[0_0_24px_rgb(189_67_127/0.12),0_8px_22px_rgb(0_0_0/0.28)]">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-center gap-[13px]">
          <span className="shrink-0 rounded-full border-2 border-accent/70 shadow-[0_0_12px] shadow-accent/20">
            <Avatar src={member.avatarUrl} login={member.login} size={52} />
          </span>
          <div className="flex min-w-0 flex-col gap-[3px]">
            <span className="text-[9px] leading-[13px] font-semibold tracking-[1.7px] text-accent-text">PROFILE</span>
            <span className="truncate text-[23px] leading-[29px] font-bold tracking-[-0.6px] text-fg">{member.login}</span>
          </div>
        </div>
        <div className="flex flex-col gap-[5px]">
          <span className="text-[9px] leading-[13px] font-semibold tracking-[1.1px] text-fg-muted">ACHIEVEMENT STARS</span>
          <div className="flex gap-1">
            {STAR_KINDS.map((k) => {
              const n = stars.filter((s) => starColorKey(s.track, s.kind) === k.color).length;
              return (
                <span
                  key={k.color}
                  title={`${k.label} stars`}
                  className={`flex h-[26px] w-[33px] items-center justify-center gap-[3px] rounded-[7px] border bg-surface-2 text-[10px] leading-[14px] font-semibold ${k.border} ${n ? "text-fg" : "text-fg-muted"}`}
                >
                  <StarIcon track={k.track} kind={k.kind} size={11} />
                  {n}
                </span>
              );
            })}
          </div>
        </div>
      </div>
      <div className="h-[92px] w-px shrink-0 bg-border-strong" />
      <div className="flex w-[104px] shrink-0 flex-col items-center gap-[3px]">
        <span className="text-[9px] leading-[13px] font-semibold tracking-[1.2px] text-fg-muted">TOTAL SCORE</span>
        <span className="text-5xl leading-[53px] font-bold tracking-[-1.8px] text-fg">{stars.length}</span>
        <span className="flex h-[26px] w-[100px] items-center justify-center gap-[5px] rounded-[8px] border border-streak/40 bg-streak/10 text-[10px] leading-[14px] font-semibold text-streak">
          <Icon name="flame" size={14} />
          {streak.current} day streak
        </span>
      </div>
    </div>
  );
}

/** A claim in "Your active claims" on the Me tab. */
export function ActiveClaimCard({ challenge: c, onOpen }: { challenge: ChallengeView; onOpen?: () => void }) {
  const prOpen = c.claim?.status === "pr_linked" || c.status === "pr_open";
  return (
    <button
      onClick={onOpen}
      className="relative flex w-full flex-col gap-2.5 rounded-[18px] border border-border bg-surface py-3.5 pr-[17px] pl-[19px] text-left shadow-[0_8px_11px_rgb(0_0_0/0.25)] transition hover:brightness-110"
    >
      <span aria-hidden className={`absolute top-1/2 left-[-1px] h-[64%] w-[3px] -translate-y-1/2 rounded-[1.5px] ${TONE[toneOf(c.type, c.difficulty)].strip}`} />
      <span className="flex w-full items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-[7px] text-[11px] leading-4 font-medium text-fg-muted">
          <Icon name="issue" size={15} className="text-accent-text" />
          <span className="truncate">
            {c.repo}#{c.issueNumber}
          </span>
        </span>
        <span
          className={`flex h-[23px] shrink-0 items-center gap-[5px] rounded-[8px] border px-2 text-[9px] leading-3 font-semibold ${
            prOpen ? "border-accent/40 bg-accent-surface text-accent-text" : "border-success/40 bg-success/10 text-success"
          }`}
        >
          <span className={`size-[5px] rounded-full ${prOpen ? "bg-accent" : "bg-success"}`} />
          {prOpen ? "PR open" : "Claimed"}
        </span>
      </span>
      <span className="text-[17px] leading-[23px] font-semibold text-fg">{c.title}</span>
      <span className="flex items-center gap-1.5 text-[10px] leading-[14px] font-semibold text-accent-text">
        Open in GitHub
        <Icon name="external-link" size={12} />
      </span>
    </button>
  );
}

// ---------- Leaderboard ----------

const TRACK_TABS: { id: LeaderboardTrack; label: string }[] = [
  { id: "overall", label: "Overall" },
  { id: "easy", label: "Easy" },
  { id: "medium", label: "Medium" },
  { id: "hard", label: "Hard" },
  { id: "season", label: "Season" },
];

const RANK_STYLE = ["text-rank-1 bg-rank-1/10 border-rank-1/25", "text-rank-2 bg-rank-2/10 border-rank-2/25", "text-rank-3 bg-rank-3/10 border-rank-3/25"];

export function LeaderboardTable({
  rows,
  track,
  viewerId,
  onTrackChange,
}: {
  rows: LeaderboardRow[];
  track: LeaderboardTrack;
  viewerId?: string;
  onTrackChange: (t: LeaderboardTrack) => void;
}) {
  const head = "text-[9px] leading-[14px] font-semibold tracking-[0.7px] text-fg-muted";
  return (
    <div className="flex flex-col gap-5">
      <Tabs tabs={TRACK_TABS} active={track} onChange={onTrackChange} />
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-[11px] leading-4 font-medium text-fg-muted">
          <h2 className="text-[10px] font-semibold tracking-[1.15px] text-fg-muted">CONTRIBUTOR RANKINGS</h2>
          <span>
            {rows.length} contributor{rows.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex h-[39px] items-center gap-3 rounded-[10px] border border-border bg-accent-surface px-3.5">
            <span className={`w-8 text-center ${head}`}>RANK</span>
            <span className={`flex-1 ${head}`}>CONTRIBUTOR</span>
            <span className={`w-[51px] text-center ${head}`}>STREAK</span>
            <span className={`w-[51px] text-right ${head}`}>SCORE</span>
          </div>
          <ol className="flex flex-col gap-2">
            {rows.map((r) => (
              <li
                key={r.member.id}
                className={`flex h-[68px] items-center gap-3 rounded-card border bg-surface px-3.5 shadow-[0_3px_4px_rgb(0_0_0/0.26)] ${
                  r.member.id === viewerId ? "border-border-strong" : "border-border"
                }`}
              >
                <span className="flex w-8 justify-center">
                  <span
                    className={`flex h-[27px] w-[29px] items-center justify-center rounded-[8px] border text-xs font-semibold ${RANK_STYLE[r.rank - 1] ?? "border-rank-other/25 bg-rank-other/10 text-rank-other"}`}
                  >
                    {r.rank}
                  </span>
                </span>
                <span className="flex min-w-0 flex-1 items-center gap-2.5">
                  <InitialsAvatar login={r.member.login} />
                  <span className="truncate text-[13px] leading-[18px] font-semibold text-fg">{r.member.login}</span>
                </span>
                <span className="flex w-[51px] items-center justify-center gap-[5px] text-[13px] font-semibold text-fg">
                  {r.streak > 0 ? (
                    <>
                      <Icon name="flame" size={14} className="text-streak" />
                      {r.streak}
                    </>
                  ) : (
                    <span className="text-xs font-medium text-fg-muted">—</span>
                  )}
                </span>
                <span className="flex w-[51px] items-center justify-end gap-1.5 text-sm font-bold text-fg">
                  {r.stars}
                  <Icon name="star" size={14} className="text-rank-1" />
                </span>
              </li>
            ))}
            {rows.length === 0 && <li className="rounded-card border border-dashed border-border p-4 text-center text-sm text-fg-muted">No stars yet — be the first!</li>}
          </ol>
        </div>
      </section>
    </div>
  );
}

// ---------- Calendar ----------

const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

function CalendarStarCount({ track, kind, count }: { track: Difficulty; kind: "pr" | "merge"; count: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" title={count > 1 ? `${count} ${track} ${kind} stars` : undefined}>
      <StarIcon track={track} kind={kind} size={15} empty={count === 0} />
      {count > 1 && <span className="font-mono text-[10px] leading-none font-semibold text-fg">x{count}</span>}
    </span>
  );
}

export function CalendarGrid({ days, todayDayNumber, onSelectDay }: { days: CalendarDay[]; todayDayNumber: number | null; onSelectDay?: (day: number) => void }) {
  const earned = days.reduce((n, d) => n + d.slots.reduce((m, s) => m + s.myStars.length, 0), 0);
  return (
    <section className="flex flex-col gap-[9px]">
      <div className="flex items-center justify-between">
        <h2 className="text-[10px] leading-4 font-semibold tracking-[1.12px] text-fg-muted">SEASON CALENDAR</h2>
        <span className="flex items-center gap-[5px] text-[10.5px] leading-4 font-medium text-fg-muted">
          <Icon name="star" size={13} className="text-accent" />
          {earned} star{earned === 1 ? "" : "s"} earned
        </span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-2.5">
        {days.map((d) => {
          const today = d.dayNumber === todayDayNumber;
          return (
            <button
              key={d.dayNumber}
              disabled={!d.unlocked}
              onClick={() => onSelectDay?.(d.dayNumber)}
              className={`flex h-28 flex-col gap-[5px] rounded-[15px] border px-2.5 pt-[9px] pb-2 text-left transition enabled:hover:brightness-125 ${
                today ? "border-success bg-success/5 shadow-[0_0_8px] shadow-success/20" : d.unlocked ? "border-border bg-surface" : "border-border/70 bg-surface/70"
              }`}
            >
              <span className="flex w-full flex-col gap-px">
                <span className="flex items-center justify-between">
                  <span className={`text-sm leading-[18px] font-bold tracking-[-0.25px] ${d.unlocked ? "text-fg" : "text-fg/80"}`}>Day {d.dayNumber}</span>
                  {today && <span className="rounded-[5px] bg-success/15 px-[5px] py-0.5 text-[8px] leading-[11px] font-bold tracking-[0.25px] text-success">TODAY</span>}
                </span>
                <span className="text-[11px] leading-[14px] font-medium text-fg-subtle">{d.date.slice(5)}</span>
              </span>
              <span className="h-px w-full bg-border-strong/60" />
              <span className="flex w-full flex-col items-center gap-px">
                {DIFFICULTIES.map((difficulty) => {
                  const slots = d.slots.filter((s) => s.difficulty === difficulty);
                  const prCount = slots.filter((s) => s.myStars.includes("pr")).length;
                  const mergeCount = slots.filter((s) => s.myStars.includes("merge")).length;
                  return (
                    <span
                      key={difficulty}
                      className={`flex h-4 items-center ${prCount > 1 || mergeCount > 1 ? "gap-2" : "gap-[13px]"}`}
                      title={slots.length > 0 ? `${difficulty}` : undefined}
                    >
                      <CalendarStarCount track={difficulty} kind="pr" count={prCount} />
                      <CalendarStarCount track={difficulty} kind="merge" count={mergeCount} />
                    </span>
                  );
                })}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
