/**
 * Rank by star count (desc); ties go to whoever reached that count first
 * (earlier lastStarAt). Exact ties share a rank.
 */
export function rankRows<T extends { stars: number; lastStarAt: string | null }>(
  rows: T[],
): (T & { rank: number })[] {
  const time = (r: T) => (r.lastStarAt ? Date.parse(r.lastStarAt) : Infinity);
  const sorted = [...rows].sort((a, b) => b.stars - a.stars || time(a) - time(b));
  const ranked: (T & { rank: number })[] = [];
  sorted.forEach((row, i) => {
    const prev = ranked[i - 1];
    const tied = prev && prev.stars === row.stars && time(prev) === time(row);
    ranked.push({ ...row, rank: tied ? prev.rank : i + 1 });
  });
  return ranked;
}
