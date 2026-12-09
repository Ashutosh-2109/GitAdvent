import type { CalendarDay, LeaderboardRow, LeaderboardTrack, Member, Star, Streak, Track } from "@gitadvent/shared";
import { Avatar, StarIcon, StarPair, Tabs } from "./primitives";

// ---------- Profile header ----------

const TRACKS: Track[] = ["easy", "medium", "hard", "season"];

export function ProfileHeader({ member, stars, streak }: { member: Member; stars: Star[]; streak: Streak }) {
  return (
    <div className="flex items-center gap-3 rounded-card border border-border bg-surface p-3">
      <Avatar src={member.avatarUrl} login={member.login} size={36} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{member.login}</div>
        <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-fg-muted">
          {TRACKS.map((track) => {
            const pr = stars.filter((s) => s.track === track && s.kind === "pr").length;
            const merge = stars.filter((s) => s.track === track && s.kind === "merge").length;
            if (!pr && !merge) return null;
            return (
              <span key={track} className="inline-flex items-center gap-0.5">
                <StarIcon track={track} kind="pr" size={12} />
                {pr}
                <StarIcon track={track} kind="merge" size={12} />
                {merge}
              </span>
            );
          })}
        </div>
      </div>
      <div className="text-right">
        <div className="text-lg font-bold leading-none">{stars.length}</div>
        <div className="text-[11px] text-fg-muted">🔥 {streak.current} day streak</div>
      </div>
    </div>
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
  return (
    <div className="space-y-2">
      <Tabs tabs={TRACK_TABS} active={track} onChange={onTrackChange} />
      <ol className="divide-y divide-border rounded-card border border-border bg-surface">
        {rows.map((r) => (
          <li key={r.member.id} className={`flex items-center gap-2 px-3 py-2 text-sm ${r.member.id === viewerId ? "bg-surface-2" : ""}`}>
            <span className="w-6 text-right font-mono text-fg-muted">{r.rank}</span>
            <Avatar src={r.member.avatarUrl} login={r.member.login} />
            <span className="flex-1 truncate">{r.member.login}</span>
            {r.streak > 1 && <span className="text-xs text-fg-muted">🔥{r.streak}</span>}
            <span className="inline-flex items-center gap-1 font-semibold">
              {r.stars}
              <StarIcon track={track === "overall" ? "medium" : track} kind="pr" size={14} />
            </span>
          </li>
        ))}
        {rows.length === 0 && <li className="p-4 text-center text-sm text-fg-muted">No stars yet — be the first!</li>}
      </ol>
    </div>
  );
}

// ---------- Calendar ----------

export function CalendarGrid({ days, todayDayNumber, onSelectDay }: { days: CalendarDay[]; todayDayNumber: number | null; onSelectDay?: (day: number) => void }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">
      {days.map((d) => (
        <button
          key={d.dayNumber}
          disabled={!d.unlocked}
          onClick={() => onSelectDay?.(d.dayNumber)}
          className={`rounded-card border bg-surface p-2 text-left disabled:opacity-40 ${
            d.dayNumber === todayDayNumber ? "border-accent" : "border-border"
          }`}
        >
          <div className="text-xs font-semibold">Day {d.dayNumber}</div>
          <div className="text-[10px] text-fg-muted">{d.date.slice(5)}</div>
          <div className="mt-1 space-y-0.5">
            {d.slots.map((s) => (
              <div key={s.challengeId}>
                <StarPair track={s.difficulty} earned={s.myStars} size={12} />
              </div>
            ))}
          </div>
        </button>
      ))}
    </div>
  );
}
