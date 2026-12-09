import { addDays, daysBetween, localDate, zonedTimeToUtc } from "./time";

type SeasonClock = {
  startsOn: string;
  lengthDays: number;
  unlockTime: string;
  timezone: string;
};

/** When day `dayNumber` (1-based) of a season unlocks. */
export function unlockAtForDay(season: Omit<SeasonClock, "lengthDays">, dayNumber: number): Date {
  return zonedTimeToUtc(addDays(season.startsOn, dayNumber - 1), season.unlockTime, season.timezone);
}

/**
 * The latest season day that has unlocked at `now`, or null if day 1 hasn't
 * unlocked yet or the season is over.
 */
export function seasonDayAt(season: SeasonClock, now: Date): number | null {
  let day = daysBetween(season.startsOn, localDate(now, season.timezone)) + 1;
  if (day >= 1 && now < unlockAtForDay(season, day)) day -= 1;
  if (day < 1 || day > season.lengthDays) return null;
  return day;
}

export function isUnlocked(challenge: { unlockAt: string | Date }, now: Date): boolean {
  return new Date(challenge.unlockAt) <= now;
}
