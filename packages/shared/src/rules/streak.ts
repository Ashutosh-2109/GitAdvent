import { addDays, daysBetween } from "./time";

/**
 * Streak = consecutive dates (season timezone) with at least one star.
 * Today without a star yet doesn't break the streak — it's still alive until
 * the day ends, like AoC.
 */
export function computeStreak(starDates: string[], today: string): { current: number; best: number } {
  const days = [...new Set(starDates)].sort();
  const set = new Set(days);

  let best = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && daysBetween(days[i - 1]!, days[i]!) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }

  let cursor = set.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  return { current, best };
}
