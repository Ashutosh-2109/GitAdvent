/**
 * Auto-merge extension point — owned by Dev B. Feature still being designed.
 *
 * The webhook handler (apps/api) calls these hooks. Today they do nothing.
 * Idea: when a challenge has auto_merge = true (set by the agent via MCP,
 * overridable by maintainers), an AI reviewer may merge the PR once checks pass.
 * The GitHub App already requests contents:write + pull_requests:write so orgs
 * won't need to re-install when this ships.
 */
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
