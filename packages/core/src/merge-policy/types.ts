import type { OrgContext } from "../scheduling/github";

export type MergeMethod = "merge" | "squash" | "rebase";
export type MergeMode = "approval_required" | "autonomous";
export type MergeDecision = "merge" | "hold" | "escalate_to_maintainer";

export type MergePolicyConfig = {
  id: string | null;
  org_id: string;
  repo_id: string | null;
  scope: "org_default" | "repository";
  merge_mode: MergeMode;
  allowed_merge_methods: MergeMethod[];
  required_ci_checks: string[];
  require_linked_issue: boolean;
  require_human_review: boolean;
  high_risk_requires_review: boolean;
  allow_close_pr: boolean;
  allowed_repositories: string[];
  max_changed_files: number | null;
  max_diff_size: number | null;
  policy_version: number;
};

export type NormalizedPr = {
  number: number;
  title: string;
  body: string | null;
  author: string | null;
  author_type: string | null;
  state: string;
  draft: boolean;
  merged: boolean;
  base_branch: string;
  head_branch: string;
  head_sha: string;
  labels: string[];
  linked_issue_numbers: number[];
  mergeable: boolean | null;
  mergeable_state: string | null;
  changed_files: number | null;
  additions: number | null;
  deletions: number | null;
  created_at: string;
  updated_at: string;
  html_url: string;
};

export type PrDiffFile = {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch: string | null;
  patch_truncated: boolean;
};

export type PrFinding = {
  file: string;
  line_hint?: string;
  severity: "low" | "medium" | "high" | "critical";
  category: string;
  explanation: string;
  impact?: string;
};

export type MergeAgentScope = {
  org: OrgContext;
  actor: string;
};
