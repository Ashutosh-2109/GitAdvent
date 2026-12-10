/**
 * PR Review & Merge Policy services — owned by Dev B.
 * Exposes both the webhook hooks (`mergePolicy`) and the full PR discovery,
 * analysis, eligibility, merge execution, and policy/audit services for apps/mcp.
 */
export * from "./types";
export * from "./discovery";
export * from "./review";
export * from "./policy-store";

export type LinkedPr = { repo: string; number: number; authorLogin: string; headSha: string };
export type MergeChallenge = { id: string; autoMerge: boolean; installationId: number };

export interface MergePolicy {
  /** A claimer's PR was linked to the challenge (star 1 awarded). */
  onPullRequestLinked(challenge: MergeChallenge, pr: LinkedPr): Promise<void>;
  /** CI finished on a linked PR. */
  onChecksCompleted(challenge: MergeChallenge, pr: LinkedPr, conclusion: string): Promise<void>;
}

export const mergePolicy: MergePolicy = {
  async onPullRequestLinked() {},
  async onChecksCompleted() {},
};
