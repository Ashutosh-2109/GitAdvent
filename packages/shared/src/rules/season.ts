import type { SeasonStatus } from "../domain";

/**
 * Season lifecycle: a draft goes live (or is dropped), a live season ends.
 * "ended" is final, and a live season can't go back to draft: members may
 * already hold claims and stars in it. Same status = no-op, always allowed.
 */
const NEXT_STATUS: Record<SeasonStatus, readonly SeasonStatus[]> = {
  draft: ["active", "ended"],
  active: ["ended"],
  ended: [],
};

export function canChangeSeasonStatus(from: SeasonStatus, to: SeasonStatus): boolean {
  return from === to || NEXT_STATUS[from].includes(to);
}
