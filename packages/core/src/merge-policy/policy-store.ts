/**
 * Database persistence, authorization, PR action execution, and audit logging
 * for the PR Review & Merge Agent.
 */
import type { Json } from "@gitadvent/db";
import { db } from "../db";
import { SchedulingError } from "../scheduling/errors";
import { assertOrgOwner, ensureRepoInDb, getInstallationClient, mapGithubError, normalizeRepoName, type OrgContext } from "../scheduling/github";
import { checkAllowedRepository, getPrDetails } from "./discovery";
import { evaluateMergeDecision, gatherPrEligibilityFacts } from "./review";
import type { MergeMethod, MergeMode, MergePolicyConfig } from "./types";

const DEFAULT_METHODS: MergeMethod[] = ["squash", "merge", "rebase"];

function defaultPolicy(orgId: string, repoId: string | null = null): MergePolicyConfig {
  return {
    id: null,
    org_id: orgId,
    repo_id: repoId,
    scope: repoId ? "repository" : "org_default",
    merge_mode: "approval_required",
    allowed_merge_methods: [...DEFAULT_METHODS],
    required_ci_checks: [],
    require_linked_issue: true,
    require_human_review: true,
    high_risk_requires_review: true,
    allow_close_pr: false,
    allowed_repositories: [],
    max_changed_files: null,
    max_diff_size: null,
    policy_version: 1,
  };
}

async function resolveRepoRowIfKnown(org: OrgContext, owner: string, repoName: string) {
  const fullName = `${owner}/${repoName}`;
  const { data } = await db()
    .from("repos")
    .select("id, full_name, enabled")
    .eq("org_id", org.id)
    .ilike("full_name", fullName)
    .maybeSingle();
  return data;
}

async function requireMaintainerMemberId(orgId: string, maintainerLogin: string): Promise<string> {
  const client = db();
  const { data: member, error: mErr } = await client
    .from("members")
    .select("id, login")
    .ilike("login", maintainerLogin.trim())
    .maybeSingle();
  if (mErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to verify maintainer "${maintainerLogin}": ${mErr.message}`);
  if (!member) throw new SchedulingError("FORBIDDEN", `Maintainer "${maintainerLogin}" is not registered in GitAdvent`);

  const { data: roleRow, error: rErr } = await client
    .from("org_roles")
    .select("role")
    .eq("org_id", orgId)
    .eq("member_id", member.id)
    .maybeSingle();
  if (rErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to verify maintainer role: ${rErr.message}`);
  if (roleRow?.role !== "maintainer") {
    throw new SchedulingError("FORBIDDEN", `Member "${member.login}" is not a maintainer for this organization`);
  }
  return member.id;
}

export async function recordMergeActivity(input: {
  org_id: string;
  repo_id?: string | null;
  repo_full_name?: string | null;
  pr_number?: number | null;
  head_sha?: string | null;
  actor: string;
  action: string;
  decision?: string | null;
  outcome: "success" | "blocked" | "failed" | "pending_approval";
  policy_version?: number | null;
  approval_id?: string | null;
  details?: Record<string, unknown>;
}) {
  const { error } = await db().from("merge_agent_activity").insert({
    org_id: input.org_id,
    repo_id: input.repo_id ?? null,
    repo_full_name: input.repo_full_name ?? null,
    pr_number: input.pr_number ?? null,
    head_sha: input.head_sha ?? null,
    actor: input.actor,
    action: input.action,
    decision: input.decision ?? null,
    outcome: input.outcome,
    policy_version: input.policy_version ?? null,
    approval_id: input.approval_id ?? null,
    details: (input.details ?? {}) as NonNullable<Json>,
  });
  if (error) {
    console.error("[merge-policy] failed to record audit activity:", error.message);
  }
}

export async function getMergePolicy(
  org: OrgContext,
  input: { owner?: string; repo?: string } = {},
): Promise<MergePolicyConfig> {
  const client = db();
  let repoId: string | null = null;
  if (input.repo) {
    const owner = assertOrgOwner(org, input.owner);
    const repoName = normalizeRepoName(owner, input.repo);
    const repoRow = await resolveRepoRowIfKnown(org, owner, repoName);
    repoId = repoRow?.id ?? null;
  }

  if (repoId) {
    const { data: repoPolicy, error: rpErr } = await client
      .from("merge_policies")
      .select("*")
      .eq("org_id", org.id)
      .eq("repo_id", repoId)
      .maybeSingle();
    if (rpErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to load repo merge policy: ${rpErr.message}`);
    if (repoPolicy) {
      return {
        id: repoPolicy.id,
        org_id: repoPolicy.org_id,
        repo_id: repoPolicy.repo_id,
        scope: "repository",
        merge_mode: repoPolicy.merge_mode as MergeMode,
        allowed_merge_methods: repoPolicy.allowed_merge_methods as MergeMethod[],
        required_ci_checks: repoPolicy.required_ci_checks,
        require_linked_issue: repoPolicy.require_linked_issue,
        require_human_review: repoPolicy.require_human_review,
        high_risk_requires_review: repoPolicy.high_risk_requires_review,
        allow_close_pr: repoPolicy.allow_close_pr,
        allowed_repositories: repoPolicy.allowed_repositories,
        max_changed_files: repoPolicy.max_changed_files,
        max_diff_size: repoPolicy.max_diff_size,
        policy_version: repoPolicy.policy_version,
      };
    }
  }

  const { data: orgPolicy, error: opErr } = await client
    .from("merge_policies")
    .select("*")
    .eq("org_id", org.id)
    .is("repo_id", null)
    .maybeSingle();

  if (opErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to load org merge policy: ${opErr.message}`);
  if (!orgPolicy) return defaultPolicy(org.id, null);

  return {
    id: orgPolicy.id,
    org_id: orgPolicy.org_id,
    repo_id: null,
    scope: "org_default",
    merge_mode: orgPolicy.merge_mode as MergeMode,
    allowed_merge_methods: orgPolicy.allowed_merge_methods as MergeMethod[],
    required_ci_checks: orgPolicy.required_ci_checks,
    require_linked_issue: orgPolicy.require_linked_issue,
    require_human_review: orgPolicy.require_human_review,
    high_risk_requires_review: orgPolicy.high_risk_requires_review,
    allow_close_pr: orgPolicy.allow_close_pr,
    allowed_repositories: orgPolicy.allowed_repositories,
    max_changed_files: orgPolicy.max_changed_files,
    max_diff_size: orgPolicy.max_diff_size,
    policy_version: orgPolicy.policy_version,
  };
}

export async function updateMergePolicy(
  org: OrgContext,
  input: {
    owner?: string;
    repo?: string;
    merge_mode?: MergeMode;
    allowed_merge_methods?: MergeMethod[];
    required_ci_checks?: string[];
    require_linked_issue?: boolean;
    require_human_review?: boolean;
    high_risk_requires_review?: boolean;
    allow_close_pr?: boolean;
    allowed_repositories?: string[];
    max_changed_files?: number | null;
    max_diff_size?: number | null;
    maintainer_login?: string;
    confirm_maintainer_authorization?: boolean;
  },
) {
  const client = db();
  let repoId: string | null = null;
  let repoFullName: string | null = null;
  if (input.repo) {
    const owner = assertOrgOwner(org, input.owner);
    const repoRow = await ensureRepoInDb(org, owner, input.repo);
    repoId = repoRow.id;
    repoFullName = repoRow.full_name;
  }

  const current = await getMergePolicy(org, { owner: input.owner, repo: input.repo });
  const isEscalating =
    (input.merge_mode === "autonomous" && current.merge_mode !== "autonomous") ||
    (input.require_human_review === false && current.require_human_review) ||
    (input.high_risk_requires_review === false && current.high_risk_requires_review) ||
    (input.allow_close_pr === true && !current.allow_close_pr);

  let updatedByMemberId: string | null = null;
  if (input.maintainer_login) {
    updatedByMemberId = await requireMaintainerMemberId(org.id, input.maintainer_login);
  } else if (isEscalating || !input.confirm_maintainer_authorization) {
    throw new SchedulingError(
      "FORBIDDEN",
      "Updating merge policy (especially enabling autonomous merge or relaxing review checks) requires a verified maintainer_login",
    );
  }

  const nextVersion = current.id && ((repoId === null && current.repo_id === null) || (repoId !== null && current.repo_id === repoId))
    ? current.policy_version + 1
    : 1;

  const nextPayload = {
    org_id: org.id,
    repo_id: repoId,
    merge_mode: input.merge_mode ?? current.merge_mode,
    allowed_merge_methods: input.allowed_merge_methods ?? current.allowed_merge_methods,
    required_ci_checks: input.required_ci_checks ?? current.required_ci_checks,
    require_linked_issue: input.require_linked_issue ?? current.require_linked_issue,
    require_human_review: input.require_human_review ?? current.require_human_review,
    high_risk_requires_review: input.high_risk_requires_review ?? current.high_risk_requires_review,
    allow_close_pr: input.allow_close_pr ?? current.allow_close_pr,
    allowed_repositories: input.allowed_repositories ?? current.allowed_repositories,
    max_changed_files: input.max_changed_files !== undefined ? input.max_changed_files : current.max_changed_files,
    max_diff_size: input.max_diff_size !== undefined ? input.max_diff_size : current.max_diff_size,
    policy_version: nextVersion,
    updated_by: updatedByMemberId,
    updated_at: new Date().toISOString(),
  };

  let saved;
  if (current.id && ((repoId === null && current.repo_id === null) || (repoId !== null && current.repo_id === repoId))) {
    const { data, error } = await client
      .from("merge_policies")
      .update(nextPayload)
      .eq("id", current.id)
      .select("*")
      .single();
    if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to update merge policy: ${error.message}`);
    saved = data;
  } else {
    const { data, error } = await client
      .from("merge_policies")
      .insert(nextPayload)
      .select("*")
      .single();
    if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to create merge policy: ${error.message}`);
    saved = data;
  }

  await recordMergeActivity({
    org_id: org.id,
    repo_id: repoId,
    repo_full_name: repoFullName,
    actor: input.maintainer_login ?? "pr-review-agent",
    action: "update_merge_policy",
    outcome: "success",
    policy_version: saved.policy_version,
    details: { scope: repoId ? "repository" : "org_default", merge_mode: saved.merge_mode },
  });

  return {
    saved: true,
    policy_version: saved.policy_version,
    policy: await getMergePolicy(org, { owner: input.owner, repo: input.repo }),
  };
}

export async function checkMergeEligibility(
  org: OrgContext,
  input: { owner?: string; repo: string; pr_number: number; schedule_id?: string },
) {
  const owner = assertOrgOwner(org, input.owner);
  const repoName = normalizeRepoName(owner, input.repo);
  const fullName = `${owner}/${repoName}`;
  const policy = await getMergePolicy(org, { owner, repo: repoName });
  checkAllowedRepository(policy.allowed_repositories, fullName);

  const { pr, tests, reviews, conflicts, protection } = await gatherPrEligibilityFacts(org, {
    owner,
    repo: repoName,
    pr_number: input.pr_number,
    policy,
  });

  const client = db();
  const repoRow = await resolveRepoRowIfKnown(org, owner, repoName);

  let approvalRow: { id: string; status: string; decided_at: string | null } | null = null;
  let challengeRow: { id: string; issue_number: number; auto_merge: boolean; status: string } | null = null;

  if (repoRow) {
    const { data: app } = await client
      .from("merge_approvals")
      .select("id, status, decided_at")
      .eq("repo_id", repoRow.id)
      .eq("pr_number", input.pr_number)
      .eq("head_sha", pr.head_sha)
      .maybeSingle();
    approvalRow = app;

    if (input.schedule_id) {
      const { data: ch } = await client
        .from("challenges")
        .select("id, issue_number, auto_merge, status")
        .eq("id", input.schedule_id)
        .eq("repo_id", repoRow.id)
        .maybeSingle();
      challengeRow = ch;
    } else if (pr.linked_issue_numbers.length > 0) {
      const { data: ch } = await client
        .from("challenges")
        .select("id, issue_number, auto_merge, status")
        .eq("repo_id", repoRow.id)
        .in("issue_number", pr.linked_issue_numbers)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      challengeRow = ch;
    }
  }

  const passedChecks: string[] = [];
  const blockers: string[] = [];
  const unknownRequirements: string[] = [];

  if (pr.state !== "open") blockers.push(`PR state is ${pr.state}, not open`);
  else passedChecks.push("pr_open");

  if (pr.draft) blockers.push("PR is still marked as draft");
  else passedChecks.push("not_draft");

  if (conflicts.status === "clean") passedChecks.push("no_merge_conflicts");
  else if (conflicts.status === "conflicting") blockers.push("PR has merge conflicts with target branch");
  else unknownRequirements.push("GitHub mergeability is currently indeterminate");

  if (tests.overall_status === "passing") passedChecks.push("ci_passing");
  else if (tests.overall_status === "failing") blockers.push(`Failing CI checks: ${tests.failing_checks.join(", ")}`);
  else if (tests.overall_status === "pending") blockers.push(`Pending CI checks: ${tests.pending_checks.join(", ")}`);
  else if (policy.required_ci_checks.length > 0 || protection.required_status_checks.length > 0) {
    blockers.push("Required CI checks exist, but no check runs or commit statuses were reported");
  }

  const allRequiredChecks = [...new Set([...policy.required_ci_checks, ...protection.required_status_checks])];
  for (const reqCheck of allRequiredChecks) {
    const passed =
      tests.check_runs.some((c) => c.name === reqCheck && c.status === "completed" && c.conclusion === "success") ||
      tests.commit_statuses.some((s) => s.context === reqCheck && s.state === "success");
    if (!passed) blockers.push(`Required CI check "${reqCheck}" has not passed`);
  }

  if (protection.status === "unknown") {
    unknownRequirements.push(protection.uncertainty_reason ?? "Branch protection rules could not be verified");
  } else {
    passedChecks.push(`branch_protection_${protection.status}`);
  }

  const neededApprovals = Math.max(
    policy.require_human_review ? 1 : 0,
    protection.required_approving_review_count ?? 0,
  );
  if (reviews.human_changes_requested.length > 0) {
    blockers.push(`Changes requested by: ${reviews.human_changes_requested.join(", ")}`);
  }
  if (reviews.human_approvals_count < neededApprovals) {
    blockers.push(`Requires ${neededApprovals} human approval(s), currently ${reviews.human_approvals_count}`);
  } else if (neededApprovals > 0) {
    passedChecks.push("human_reviews_satisfied");
  }

  if (policy.require_linked_issue && pr.linked_issue_numbers.length === 0) {
    blockers.push("Policy requires a linked GitAdvent issue (e.g. 'Closes #N')");
  } else if (pr.linked_issue_numbers.length > 0) {
    passedChecks.push(`linked_issues:${pr.linked_issue_numbers.join(",")}`);
  }

  if (policy.max_changed_files !== null && pr.changed_files !== null && pr.changed_files > policy.max_changed_files) {
    blockers.push(`Changed files (${pr.changed_files}) exceed max_changed_files (${policy.max_changed_files})`);
  }
  const diffLines = (pr.additions ?? 0) + (pr.deletions ?? 0);
  if (policy.max_diff_size !== null && diffLines > policy.max_diff_size) {
    blockers.push(`Diff lines (${diffLines}) exceed max_diff_size (${policy.max_diff_size})`);
  }

  const eligible = blockers.length === 0 && unknownRequirements.length === 0;

  return {
    repo: fullName,
    pr_number: pr.number,
    head_sha: pr.head_sha,
    base_branch: pr.base_branch,
    merge_mode: policy.merge_mode,
    policy_version: policy.policy_version,
    eligible,
    passed_checks: passedChecks,
    blockers,
    unknown_requirements: unknownRequirements,
    approval_status: approvalRow?.status ?? null,
    approval_id: approvalRow?.id ?? null,
    challenge: challengeRow,
    ci_summary: {
      overall_status: tests.overall_status,
      failing_checks: tests.failing_checks,
      pending_checks: tests.pending_checks,
    },
    reviews_summary: {
      human_approvals_count: reviews.human_approvals_count,
      human_changes_requested: reviews.human_changes_requested,
    },
    conflict_status: conflicts.status,
  };
}

export async function ensurePendingApprovalRecord(
  org: OrgContext,
  input: {
    repoFullName: string;
    prNumber: number;
    headSha: string;
    prUrl: string;
    reviewSummary: string;
    recommendation: string;
    blockers: string[];
  },
) {
  const [owner, repoName] = input.repoFullName.split("/");
  const repoRow = await ensureRepoInDb(org, owner, repoName!);
  const client = db();

  const { data: existing } = await client
    .from("merge_approvals")
    .select("id, status")
    .eq("repo_id", repoRow.id)
    .eq("pr_number", input.prNumber)
    .eq("head_sha", input.headSha)
    .maybeSingle();

  if (existing) return existing;

  const { data: inserted, error } = await client
    .from("merge_approvals")
    .insert({
      org_id: org.id,
      repo_id: repoRow.id,
      pr_number: input.prNumber,
      head_sha: input.headSha,
      status: "pending",
      review_summary: input.reviewSummary,
      recommendation: input.recommendation,
      blockers: input.blockers as unknown as NonNullable<Json>,
      pr_url: input.prUrl,
      requested_by: "pr-review-agent",
    })
    .select("id, status")
    .single();

  if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to create pending merge approval: ${error.message}`);
  return inserted;
}

export async function submitPrReview(
  org: OrgContext,
  input: {
    owner?: string;
    repo: string;
    pr_number: number;
    action: "APPROVE" | "REQUEST_CHANGES" | "COMMENT";
    body: string;
    comments?: Array<{ path: string; line: number; body: string }>;
  },
) {
  const owner = assertOrgOwner(org, input.owner);
  const repoName = normalizeRepoName(owner, input.repo);
  const fullName = `${owner}/${repoName}`;
  const policy = await getMergePolicy(org, { owner, repo: repoName });
  checkAllowedRepository(policy.allowed_repositories, fullName);

  const octokit = await getInstallationClient(org);
  const { pull_request: pr } = await getPrDetails(org, { owner, repo: repoName, pr_number: input.pr_number });

  const aiBody = `${input.body.trim()}\n\n---\n<sub>🤖 GitAdvent PR Review Agent · AI-generated review (not a human maintainer approval)</sub>\n<!-- gitadvent:ai-review -->`;

  try {
    const res = await octokit.request("POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews", {
      owner,
      repo: repoName,
      pull_number: input.pr_number,
      commit_id: pr.head_sha,
      event: input.action,
      body: aiBody,
      ...(input.comments?.length
        ? {
            comments: input.comments.map((c) => ({
              path: c.path,
              line: c.line,
              side: "RIGHT" as const,
              body: c.body,
            })),
          }
        : {}),
    });

    await recordMergeActivity({
      org_id: org.id,
      repo_full_name: fullName,
      pr_number: input.pr_number,
      head_sha: pr.head_sha,
      actor: "pr-review-agent",
      action: input.action === "REQUEST_CHANGES" ? "request_pr_changes" : "submit_pr_review",
      decision: input.action,
      outcome: "success",
      policy_version: policy.policy_version,
      details: { review_id: Number(res.data.id), state: res.data.state },
    });

    return {
      review_id: Number(res.data.id),
      state: res.data.state,
      html_url: res.data.html_url,
      head_sha: pr.head_sha,
    };
  } catch (err) {
    await recordMergeActivity({
      org_id: org.id,
      repo_full_name: fullName,
      pr_number: input.pr_number,
      head_sha: pr.head_sha,
      actor: "pr-review-agent",
      action: input.action === "REQUEST_CHANGES" ? "request_pr_changes" : "submit_pr_review",
      decision: input.action,
      outcome: "failed",
      policy_version: policy.policy_version,
      details: { error: err instanceof Error ? err.message : String(err) },
    });
    throw mapGithubError(err, `Failed to submit review on ${fullName}#${input.pr_number}`);
  }
}

export async function addPrComment(
  org: OrgContext,
  input: { owner?: string; repo: string; pr_number: number; body: string; idempotency_key?: string },
) {
  const owner = assertOrgOwner(org, input.owner);
  const repoName = normalizeRepoName(owner, input.repo);
  const fullName = `${owner}/${repoName}`;
  const policy = await getMergePolicy(org, { owner, repo: repoName });
  checkAllowedRepository(policy.allowed_repositories, fullName);

  const octokit = await getInstallationClient(org);
  const marker = input.idempotency_key ? `<!-- gitadvent:pr-comment:${input.idempotency_key} -->` : null;

  try {
    if (marker) {
      const existing = await octokit.request("GET /repos/{owner}/{repo}/issues/{issue_number}/comments", {
        owner,
        repo: repoName,
        issue_number: input.pr_number,
        per_page: 50,
      });
      const dup = existing.data.find((c) => (c.body ?? "").includes(marker));
      if (dup) {
        return {
          comment_id: Number(dup.id),
          html_url: dup.html_url,
          deduplicated: true,
        };
      }
    }

    const body = marker ? `${marker}\n${input.body.trim()}` : input.body.trim();
    const res = await octokit.request("POST /repos/{owner}/{repo}/issues/{issue_number}/comments", {
      owner,
      repo: repoName,
      issue_number: input.pr_number,
      body,
    });

    await recordMergeActivity({
      org_id: org.id,
      repo_full_name: fullName,
      pr_number: input.pr_number,
      actor: "pr-review-agent",
      action: "add_pr_comment",
      outcome: "success",
      policy_version: policy.policy_version,
      details: { comment_id: Number(res.data.id) },
    });

    return {
      comment_id: Number(res.data.id),
      html_url: res.data.html_url,
      deduplicated: false,
    };
  } catch (err) {
    throw mapGithubError(err, `Failed to comment on ${fullName}#${input.pr_number}`);
  }
}

export async function mergePullRequest(
  org: OrgContext,
  input: {
    owner?: string;
    repo: string;
    pr_number: number;
    merge_method?: MergeMethod;
    expected_head_sha?: string;
    commit_title?: string;
    commit_message?: string;
  },
) {
  const owner = assertOrgOwner(org, input.owner);
  const repoName = normalizeRepoName(owner, input.repo);
  const fullName = `${owner}/${repoName}`;
  const policy = await getMergePolicy(org, { owner, repo: repoName });
  checkAllowedRepository(policy.allowed_repositories, fullName);

  const method: MergeMethod = input.merge_method ?? policy.allowed_merge_methods[0] ?? "squash";
  if (!policy.allowed_merge_methods.includes(method)) {
    throw new SchedulingError(
      "FORBIDDEN",
      `Merge method "${method}" is not allowed by policy (allowed: ${policy.allowed_merge_methods.join(", ")})`,
    );
  }

  const { pull_request: latestPr } = await getPrDetails(org, { owner, repo: repoName, pr_number: input.pr_number });
  if (input.expected_head_sha && latestPr.head_sha !== input.expected_head_sha) {
    await recordMergeActivity({
      org_id: org.id,
      repo_full_name: fullName,
      pr_number: input.pr_number,
      head_sha: latestPr.head_sha,
      actor: "pr-review-agent",
      action: "merge_pull_request",
      decision: "hold",
      outcome: "blocked",
      policy_version: policy.policy_version,
      details: { reason: "stale_head_sha", expected: input.expected_head_sha, actual: latestPr.head_sha },
    });
    throw new SchedulingError(
      "CONFLICT",
      `PR head SHA changed (expected ${input.expected_head_sha}, current ${latestPr.head_sha}); re-evaluate before merging.`,
    );
  }

  const eligibility = await checkMergeEligibility(org, { owner, repo: repoName, pr_number: input.pr_number });
  const decision = evaluateMergeDecision({
    policy,
    eligibility,
    conflict_status: eligibility.conflict_status,
  });

  if (policy.merge_mode === "approval_required" && eligibility.approval_status !== "approved") {
    const approval = await ensurePendingApprovalRecord(org, {
      repoFullName: fullName,
      prNumber: input.pr_number,
      headSha: latestPr.head_sha,
      prUrl: latestPr.html_url,
      reviewSummary: `Awaiting maintainer approval before merging PR #${input.pr_number}`,
      recommendation: eligibility.eligible ? "merge" : "hold",
      blockers: eligibility.blockers,
    });

    await recordMergeActivity({
      org_id: org.id,
      repo_full_name: fullName,
      pr_number: input.pr_number,
      head_sha: latestPr.head_sha,
      actor: "pr-review-agent",
      action: "merge_pull_request",
      decision: "escalate_to_maintainer",
      outcome: "pending_approval",
      policy_version: policy.policy_version,
      approval_id: approval.id,
      details: { blockers: eligibility.blockers },
    });

    throw new SchedulingError(
      "FORBIDDEN",
      `Maintainer approval required before merging ${fullName}#${input.pr_number} (approval_id: ${approval.id})`,
      { approval_id: approval.id, status: approval.status },
    );
  }

  if (policy.merge_mode === "autonomous" && eligibility.challenge && !eligibility.challenge.auto_merge) {
    await recordMergeActivity({
      org_id: org.id,
      repo_full_name: fullName,
      pr_number: input.pr_number,
      head_sha: latestPr.head_sha,
      actor: "pr-review-agent",
      action: "merge_pull_request",
      decision: "escalate_to_maintainer",
      outcome: "blocked",
      policy_version: policy.policy_version,
      details: { reason: "challenge_auto_merge_disabled", challenge_id: eligibility.challenge.id },
    });
    throw new SchedulingError(
      "FORBIDDEN",
      `Linked challenge #${eligibility.challenge.issue_number} does not have auto_merge enabled`,
    );
  }

  if (decision.decision !== "merge") {
    await recordMergeActivity({
      org_id: org.id,
      repo_full_name: fullName,
      pr_number: input.pr_number,
      head_sha: latestPr.head_sha,
      actor: "pr-review-agent",
      action: "merge_pull_request",
      decision: decision.decision,
      outcome: "blocked",
      policy_version: policy.policy_version,
      details: { reason: decision.reason, blockers: eligibility.blockers, unknown: eligibility.unknown_requirements },
    });
    throw new SchedulingError("CONFLICT", decision.reason, {
      blockers: eligibility.blockers,
      unknown_requirements: eligibility.unknown_requirements,
    });
  }

  const octokit = await getInstallationClient(org);
  try {
    const res = await octokit.request("PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge", {
      owner,
      repo: repoName,
      pull_number: input.pr_number,
      sha: latestPr.head_sha,
      merge_method: method,
      ...(input.commit_title ? { commit_title: input.commit_title } : {}),
      ...(input.commit_message ? { commit_message: input.commit_message } : {}),
    });

    await recordMergeActivity({
      org_id: org.id,
      repo_full_name: fullName,
      pr_number: input.pr_number,
      head_sha: latestPr.head_sha,
      actor: "pr-review-agent",
      action: "merge_pull_request",
      decision: "merge",
      outcome: "success",
      policy_version: policy.policy_version,
      approval_id: eligibility.approval_id,
      details: { merge_method: method, merge_commit_sha: res.data.sha },
    });

    return {
      merged: Boolean(res.data.merged),
      merge_commit_sha: res.data.sha,
      message: res.data.message,
      head_sha: latestPr.head_sha,
      merge_method: method,
    };
  } catch (err) {
    await recordMergeActivity({
      org_id: org.id,
      repo_full_name: fullName,
      pr_number: input.pr_number,
      head_sha: latestPr.head_sha,
      actor: "pr-review-agent",
      action: "merge_pull_request",
      decision: "merge",
      outcome: "failed",
      policy_version: policy.policy_version,
      details: { error: err instanceof Error ? err.message : String(err) },
    });
    throw mapGithubError(err, `Failed to merge ${fullName}#${input.pr_number}`);
  }
}

export async function closePullRequest(
  org: OrgContext,
  input: { owner?: string; repo: string; pr_number: number; reason: string; maintainer_login?: string },
) {
  const owner = assertOrgOwner(org, input.owner);
  const repoName = normalizeRepoName(owner, input.repo);
  const fullName = `${owner}/${repoName}`;
  const policy = await getMergePolicy(org, { owner, repo: repoName });
  checkAllowedRepository(policy.allowed_repositories, fullName);

  if (!policy.allow_close_pr) {
    if (!input.maintainer_login) {
      throw new SchedulingError(
        "FORBIDDEN",
        "Closing PRs is disabled by policy (`allow_close_pr=false`) unless an authorized maintainer_login is provided",
      );
    }
    await requireMaintainerMemberId(org.id, input.maintainer_login);
  }

  const octokit = await getInstallationClient(org);
  try {
    const res = await octokit.request("PATCH /repos/{owner}/{repo}/pulls/{pull_number}", {
      owner,
      repo: repoName,
      pull_number: input.pr_number,
      state: "closed",
    });

    await recordMergeActivity({
      org_id: org.id,
      repo_full_name: fullName,
      pr_number: input.pr_number,
      head_sha: res.data.head.sha,
      actor: input.maintainer_login ?? "pr-review-agent",
      action: "close_pull_request",
      decision: "close",
      outcome: "success",
      policy_version: policy.policy_version,
      details: { reason: input.reason },
    });

    return {
      pr_number: res.data.number,
      state: res.data.state,
      html_url: res.data.html_url,
      reason: input.reason,
    };
  } catch (err) {
    throw mapGithubError(err, `Failed to close ${fullName}#${input.pr_number}`);
  }
}

export async function getPendingMergeApprovals(
  org: OrgContext,
  input: { repo?: string; status?: "pending" | "approved" | "rejected" | "expired"; limit?: number } = {},
) {
  const client = db();
  const status = input.status ?? "pending";
  const limit = Math.min(100, Math.max(1, input.limit ?? 30));

  let query = client
    .from("merge_approvals")
    .select("id, repo_id, pr_number, head_sha, status, review_summary, recommendation, blockers, pr_url, requested_by, decided_at, created_at, repos!inner(full_name)")
    .eq("org_id", org.id)
    .eq("status", status)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (input.repo) {
    const owner = assertOrgOwner(org);
    const repoName = normalizeRepoName(owner, input.repo);
    const repoRow = await resolveRepoRowIfKnown(org, owner, repoName);
    if (!repoRow) return { count: 0, approvals: [] };
    query = query.eq("repo_id", repoRow.id);
  }

  const { data, error } = await query;
  if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to load merge approvals: ${error.message}`);

  return {
    count: data?.length ?? 0,
    approvals: (data ?? []).map((row) => ({
      approval_id: row.id,
      repo: (row.repos as unknown as { full_name: string }).full_name,
      pr_number: row.pr_number,
      head_sha: row.head_sha,
      status: row.status,
      review_summary: row.review_summary,
      recommendation: row.recommendation,
      blockers: row.blockers,
      pr_url: row.pr_url,
      requested_by: row.requested_by,
      decided_at: row.decided_at,
      created_at: row.created_at,
    })),
  };
}

export async function getMergeAgentActivity(
  org: OrgContext,
  input: {
    repo?: string;
    pr_number?: number;
    outcome?: "success" | "blocked" | "failed" | "pending_approval";
    since?: string;
    until?: string;
    limit?: number;
  } = {},
) {
  const limit = Math.min(100, Math.max(1, input.limit ?? 50));
  let query = db()
    .from("merge_agent_activity")
    .select("id, repo_full_name, pr_number, head_sha, actor, action, decision, outcome, policy_version, approval_id, details, created_at")
    .eq("org_id", org.id)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (input.repo) {
    const owner = assertOrgOwner(org);
    const repoName = normalizeRepoName(owner, input.repo);
    query = query.ilike("repo_full_name", `${owner}/${repoName}`);
  }
  if (input.pr_number !== undefined) query = query.eq("pr_number", input.pr_number);
  if (input.outcome) query = query.eq("outcome", input.outcome);
  if (input.since) query = query.gte("created_at", input.since);
  if (input.until) query = query.lte("created_at", input.until);

  const { data, error } = await query;
  if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to query merge agent activity: ${error.message}`);

  return {
    count: data?.length ?? 0,
    activity: data ?? [],
  };
}
