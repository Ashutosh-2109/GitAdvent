/**
 * Scheduling service — owned by Dev B. Used by BOTH apps/mcp (agent tools)
 * and apps/api (Manage tab), so the agent and maintainers follow one set of
 * rules. Validate input with ScheduleItem / ChallengePatch from @gitadvent/shared
 * and compute unlock_at with unlockAtForDay() unless an override is given.
 */
import type { ChallengePatch, ScheduleItem } from "@gitadvent/shared";

export type CandidateIssue = {
  repo: string;
  number: number;
  title: string;
  labels: string[];
  bodyExcerpt: string;
  comments: number;
  createdAt: string;
};

const todo = (fn: string): never => {
  throw new Error(`scheduling.${fn} is not implemented yet (Dev B)`);
};

/** Open issues in the org's enabled repos that aren't scheduled in this season. */
export async function listCandidateIssues(_orgId: string, _seasonId: string, _opts?: { repo?: string; label?: string }): Promise<CandidateIssue[]> {
  return todo("listCandidateIssues");
}

/** Batch upsert (unique on season + repo + issue). Returns created/updated ids. */
export async function scheduleChallenges(_seasonId: string, _items: ScheduleItem[], _source: "agent" | "maintainer"): Promise<{ ids: string[] }> {
  return todo("scheduleChallenges");
}

export async function updateChallenge(_challengeId: string, _patch: ChallengePatch): Promise<void> {
  return todo("updateChallenge");
}

/** Remove a challenge that has no live claim and no stars. */
export async function unscheduleChallenge(_challengeId: string): Promise<void> {
  return todo("unscheduleChallenge");
}
