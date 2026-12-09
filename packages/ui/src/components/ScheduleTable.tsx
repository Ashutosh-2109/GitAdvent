import type { ChallengePatch, ChallengeView, Difficulty } from "@gitadvent/shared";
import { DifficultyTag } from "./primitives";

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
  const sorted = [...challenges].sort((a, b) => (a.dayNumber ?? 99) - (b.dayNumber ?? 99) || a.unlockAt.localeCompare(b.unlockAt));
  const select = "rounded border border-border bg-canvas px-1 py-0.5 text-xs";

  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface">
      <table className="w-full text-left text-xs">
        <thead className="text-fg-muted">
          <tr className="border-b border-border">
            <th className="p-2">Issue</th>
            <th className="p-2">Day</th>
            <th className="p-2">Level</th>
            <th className="p-2">Lock</th>
            <th className="p-2" title="Auto-merge">⚡</th>
            <th className="p-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {sorted.map((c) => {
            const hidden = Date.parse(c.unlockAt) > now.getTime();
            return (
              <tr key={c.id} className={hidden ? "opacity-70" : ""}>
                <td className="p-2">
                  <button onClick={() => onOpen?.(c)} className="block w-40 truncate text-left font-medium hover:underline" title={c.title}>
                    {c.title}
                  </button>
                  <span className="text-fg-muted">
                    #{c.issueNumber} {hidden && "· 🔒 hidden"}
                  </span>
                </td>
                <td className="p-2">
                  {c.type === "season" ? (
                    <DifficultyTag type="season" difficulty={null} />
                  ) : (
                    <select className={select} value={c.dayNumber ?? 1} onChange={(e) => onChange(c.id, { dayNumber: Number(e.target.value) })}>
                      {Array.from({ length: lengthDays }, (_, i) => (
                        <option key={i + 1} value={i + 1}>
                          {i + 1}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="p-2">
                  {c.type === "daily" && (
                    <select className={select} value={c.difficulty ?? "easy"} onChange={(e) => onChange(c.id, { difficulty: e.target.value as Difficulty })}>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  )}
                </td>
                <td className="p-2 whitespace-nowrap">
                  {c.type === "daily"
                    ? `${Math.round((c.claimDurationMinutes ?? 0) / 60) || "default"}${c.claimDurationMinutes ? "h" : ""}`
                    : `${c.maxClaimDays ?? "default"}${c.maxClaimDays ? "d" : ""}`}
                </td>
                <td className="p-2">
                  <input type="checkbox" checked={c.autoMerge} onChange={(e) => onChange(c.id, { autoMerge: e.target.checked })} />
                </td>
                <td className="p-2">
                  <button onClick={() => onRemove(c.id)} className="text-fg-muted hover:text-danger" title="Unschedule">
                    ✕
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
