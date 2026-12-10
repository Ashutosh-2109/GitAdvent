/**
 * PR analysis, security/quality checks, CI checks, conflict detection,
 * branch protection inspection, and merge eligibility/decision evaluation.
 */
import { SchedulingError } from "../scheduling/errors";
import { assertOrgOwner, getInstallationClient, mapGithubError, normalizeRepoName, type OrgContext } from "../scheduling/github";
import { getPrDetails, getPrReviews } from "./discovery";
import type { MergeDecision, MergePolicyConfig, PrDiffFile, PrFinding } from "./types";

const SECURITY_PATTERNS: Array<{
  pattern: RegExp;
  severity: PrFinding["severity"];
  category: string;
  explanation: string;
}> = [
  {
    pattern: /\b(AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|sb_secret_[A-Za-z0-9_-]{16,}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----)\b/,
    severity: "critical",
    category: "exposed_secret",
    explanation: "Added line appears to contain a hardcoded API token, secret, or private key",
  },
  {
    pattern: /\b(eval\s*\(|new\s+Function\s*\(|child_process|execSync\s*\(|shell:\s*true)\b/,
    severity: "high",
    category: "code_or_command_execution",
    explanation: "Added line introduces dynamic code execution or shell command invocation",
  },
  {
    pattern: /\b(dangerouslySetInnerHTML|innerHTML\s*=|document\.write\s*\()\b/,
    severity: "high",
    category: "xss_sink",
    explanation: "Added line introduces raw HTML injection sink",
  },
  {
    pattern: /\b(NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]0['"]|rejectUnauthorized\s*:\s*false)\b/,
    severity: "high",
    category: "tls_bypass",
    explanation: "Added line disables TLS certificate verification",
  },
  {
    pattern: /\b(sql\.raw|queryRawUnsafe|\$\{[^}]+\}.*\b(?:SELECT|INSERT|UPDATE|DELETE)\b)/i,
    severity: "high",
    category: "sql_injection_risk",
    explanation: "Added line interpolates values into SQL text",
  },
];

const SENSITIVE_FILES = [
  /^\.github\/workflows\//i,
  /auth|session|jwt|permission|rbac|security|webhook|oauth|migration/i,
  /package\.json$|pnpm-lock\.yaml$/i,
];

function addedLines(patch: string | null): string[] {
  if (!patch) return [];
  return patch
    .split("\n")
    .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
    .map((l) => l.slice(1));
}

export function analyzePrChanges(input: {
  pr?: { title?: string; body?: string | null; base_branch?: string; head_branch?: string };
  files: PrDiffFile[];
  repository_context?: { conventions?: string };
}) {
  const findings: PrFinding[] = [];
  const touchedSensitiveAreas: string[] = [];

  for (const f of input.files) {
    if (SENSITIVE_FILES.some((re) => re.test(f.filename))) {
      touchedSensitiveAreas.push(f.filename);
    }
    const lines = addedLines(f.patch);
    if (f.status === "modified" && f.changes > 400) {
      findings.push({
        file: f.filename,
        severity: "medium",
        category: "large_file_change",
        explanation: `Large change (${f.changes} lines) increases review uncertainty and regression surface`,
        impact: "Review carefully for unintended side effects",
      });
    }
    if (lines.some((l) => /\b(TODO|FIXME|XXX)\b/.test(l))) {
      findings.push({
        file: f.filename,
        severity: "low",
        category: "unfinished_marker",
        explanation: "Added code contains TODO/FIXME marker",
      });
    }
    if (lines.some((l) => /\bas\s+any\b|:\s*any\b|@ts-ignore|@ts-expect-error/.test(l))) {
      findings.push({
        file: f.filename,
        severity: "medium",
        category: "type_safety_bypass",
        explanation: "Added code weakens TypeScript checks with `any` or `@ts-ignore`",
      });
    }
    if (f.patch_truncated) {
      findings.push({
        file: f.filename,
        severity: "low",
        category: "truncated_diff",
        explanation: "Diff was truncated due to size; remaining hunks were not inspected",
      });
    }
  }

  return {
    files_analyzed: input.files.length,
    sensitive_files_touched: touchedSensitiveAreas,
    findings,
    uncertainty:
      input.files.some((f) => f.patch_truncated || f.patch === null)
        ? "Some file diffs were truncated or binary; full file inspection recommended"
        : null,
  };
}

export function checkPrQuality(input: {
  files: PrDiffFile[];
  coding_standards?: string;
}) {
  const findings: PrFinding[] = [];
  const hasSourceCode = input.files.some((f) => /\.(ts|tsx|js|jsx|py)$/.test(f.filename) && !/\.test\.|\.spec\./.test(f.filename));
  const hasTests = input.files.some((f) => /\.test\.|\.spec\.|__tests__|\/tests?\//i.test(f.filename));

  if (hasSourceCode && !hasTests) {
    findings.push({
      file: "(overall)",
      severity: "low",
      category: "missing_tests",
      explanation: "Source files changed without corresponding test file updates",
    });
  }

  for (const f of input.files) {
    const lines = addedLines(f.patch);
    if (lines.some((l) => /\bconsole\.(log|debug)\(/.test(l)) && !/\.test\./.test(f.filename)) {
      findings.push({
        file: f.filename,
        severity: "low",
        category: "debug_logging",
        explanation: "Added `console.log`/`console.debug` statement outside tests",
      });
    }
  }

  return {
    findings,
    style_note: "Quality suggestions alone should not block merges when tests and policy requirements pass.",
  };
}

export function checkPrSecurity(input: {
  files: PrDiffFile[];
}) {
  const vulnerabilities: PrFinding[] = [];
  const highRiskFiles: string[] = [];

  for (const f of input.files) {
    if (/^\.env($|\.)/i.test(f.filename) && !/\.example$/i.test(f.filename)) {
      vulnerabilities.push({
        file: f.filename,
        severity: "critical",
        category: "env_file_committed",
        explanation: "PR adds or modifies an environment file that may contain secrets",
      });
    }
    if (SENSITIVE_FILES.some((re) => re.test(f.filename))) {
      highRiskFiles.push(f.filename);
    }

    const lines = addedLines(f.patch);
    for (const rule of SECURITY_PATTERNS) {
      if (lines.some((l) => rule.pattern.test(l))) {
        vulnerabilities.push({
          file: f.filename,
          severity: rule.severity,
          category: rule.category,
          explanation: rule.explanation,
        });
      }
    }
  }

  return {
    vulnerabilities,
    high_risk_files: highRiskFiles,
    high_risk_detected: vulnerabilities.some((v) => v.severity === "high" || v.severity === "critical") || highRiskFiles.length > 0,
    scanner_disclaimer: "Pattern-based diff inspection is not a substitute for dedicated SAST/secret scanners.",
  };
}

export async function checkPrTests(
  org: OrgContext,
  input: { owner?: string; repo: string; pr_number?: number; head_sha?: string },
) {
  const owner = assertOrgOwner(org, input.owner);
  const repoName = normalizeRepoName(owner, input.repo);
  const fullName = `${owner}/${repoName}`;
  const octokit = await getInstallationClient(org);

  let ref = input.head_sha;
  if (!ref) {
    if (!input.pr_number) {
      throw new SchedulingError("VALIDATION_ERROR", "Provide either pr_number or head_sha");
    }
    const pr = await getPrDetails(org, { owner, repo: repoName, pr_number: input.pr_number });
    ref = pr.pull_request.head_sha;
  }

  try {
    const [checksRes, statusRes] = await Promise.all([
      octokit.request("GET /repos/{owner}/{repo}/commits/{ref}/check-runs", {
        owner,
        repo: repoName,
        ref,
        per_page: 100,
      }),
      octokit.request("GET /repos/{owner}/{repo}/commits/{ref}/status", {
        owner,
        repo: repoName,
        ref,
      }),
    ]);

    const checkRuns = checksRes.data.check_runs.map((c) => ({
      name: c.name,
      status: c.status,
      conclusion: c.conclusion ?? null,
      details_url: c.details_url ?? c.html_url ?? null,
    }));

    const commitStatuses = statusRes.data.statuses.map((s) => ({
      context: s.context,
      state: s.state,
      target_url: s.target_url ?? null,
    }));

    const failing = [
      ...checkRuns
        .filter((c) => c.status === "completed" && c.conclusion && !["success", "neutral", "skipped"].includes(c.conclusion))
        .map((c) => `${c.name} (${c.conclusion})`),
      ...commitStatuses.filter((s) => s.state === "failure" || s.state === "error").map((s) => `${s.context} (${s.state})`),
    ];

    const pending = [
      ...checkRuns.filter((c) => c.status !== "completed").map((c) => c.name),
      ...commitStatuses.filter((s) => s.state === "pending").map((s) => s.context),
    ];

    const total = checkRuns.length + commitStatuses.length;
    const overallStatus =
      failing.length > 0 ? "failing" : pending.length > 0 ? "pending" : total === 0 ? "no_checks_reported" : "passing";

    return {
      repo: fullName,
      head_sha: ref,
      overall_status: overallStatus,
      total_checks: total,
      failing_checks: failing,
      pending_checks: pending,
      check_runs: checkRuns,
      commit_statuses: commitStatuses,
    };
  } catch (err) {
    throw mapGithubError(err, `Failed to fetch CI checks for ${fullName}@${ref}`);
  }
}

export function generatePrReview(input: {
  pr: { number: number; title: string; head_sha?: string };
  test_results?: { overall_status: string; failing_checks?: string[]; pending_checks?: string[] };
  analysis_findings?: PrFinding[];
  quality_findings?: PrFinding[];
  security_findings?: PrFinding[];
}) {
  const allFindings = [
    ...(input.security_findings ?? []),
    ...(input.analysis_findings ?? []),
    ...(input.quality_findings ?? []),
  ];
  const criticalOrHigh = allFindings.filter((f) => f.severity === "critical" || f.severity === "high");
  const failingTests = input.test_results?.failing_checks ?? [];
  const pendingTests = input.test_results?.pending_checks ?? [];
  const unresolvedQuestions: string[] = [];

  if (!input.test_results) {
    unresolvedQuestions.push("CI check status was not supplied; run check_pr_tests before recommending approval.");
  }
  if (pendingTests.length > 0) {
    unresolvedQuestions.push(`Pending CI checks: ${pendingTests.join(", ")}`);
  }

  let recommendation: "approve" | "request_changes" | "needs_human_review" = "approve";
  if (failingTests.length > 0 || criticalOrHigh.length > 0) {
    recommendation = "request_changes";
  } else if (!input.test_results || pendingTests.length > 0 || allFindings.some((f) => f.severity === "medium")) {
    recommendation = "needs_human_review";
  }

  const maxSeverity =
    allFindings.some((f) => f.severity === "critical")
      ? "critical"
      : allFindings.some((f) => f.severity === "high")
        ? "high"
        : allFindings.some((f) => f.severity === "medium")
          ? "medium"
          : allFindings.length > 0
            ? "low"
            : "none";

  return {
    pr_number: input.pr.number,
    head_sha: input.pr.head_sha ?? null,
    summary: `Reviewed PR #${input.pr.number} ("${input.pr.title}"): ${allFindings.length} finding(s), CI status: ${input.test_results?.overall_status ?? "not_checked"}.`,
    severity: maxSeverity,
    findings: allFindings,
    evidence: {
      ci_status: input.test_results?.overall_status ?? "not_checked",
      failing_checks: failingTests,
      pending_checks: pendingTests,
    },
    unresolved_questions: unresolvedQuestions,
    recommendation,
  };
}

export async function checkMergeConflicts(
  org: OrgContext,
  input: { owner?: string; repo: string; pr_number: number; retry_if_unknown?: boolean },
) {
  const owner = assertOrgOwner(org, input.owner);
  const repoName = normalizeRepoName(owner, input.repo);
  const fullName = `${owner}/${repoName}`;
  const retry = input.retry_if_unknown ?? true;

  let pr = (await getPrDetails(org, { owner, repo: repoName, pr_number: input.pr_number })).pull_request;
  if (retry && pr.mergeable === null && pr.state === "open") {
    await new Promise((r) => setTimeout(r, 1000));
    pr = (await getPrDetails(org, { owner, repo: repoName, pr_number: input.pr_number })).pull_request;
  }

  const status =
    pr.mergeable === true ? "clean" : pr.mergeable === false ? "conflicting" : "indeterminate";

  return {
    repo: fullName,
    pr_number: input.pr_number,
    head_sha: pr.head_sha,
    state: pr.state,
    status,
    mergeable: pr.mergeable,
    mergeable_state: pr.mergeable_state,
  };
}

export async function checkBranchProtection(
  org: OrgContext,
  input: { owner?: string; repo: string; branch: string },
) {
  const owner = assertOrgOwner(org, input.owner);
  const repoName = normalizeRepoName(owner, input.repo);
  const fullName = `${owner}/${repoName}`;
  const octokit = await getInstallationClient(org);

  let protectionStatus: "protected" | "not_protected" | "unknown" = "unknown";
  let requiredStatusChecks: string[] = [];
  let requiredApprovingReviews: number | null = null;
  let requireCodeOwnerReviews = false;
  let uncertaintyReason: string | null = null;

  try {
    const protRes = await octokit.request("GET /repos/{owner}/{repo}/branches/{branch}/protection", {
      owner,
      repo: repoName,
      branch: input.branch,
    });
    protectionStatus = "protected";
    requiredStatusChecks = protRes.data.required_status_checks?.contexts ?? [];
    requiredApprovingReviews = protRes.data.required_pull_request_reviews?.required_approving_review_count ?? 0;
    requireCodeOwnerReviews = Boolean(protRes.data.required_pull_request_reviews?.require_code_owner_reviews);
  } catch (err) {
    const status = typeof err === "object" && err !== null && "status" in err ? Number((err as { status?: number }).status) : undefined;
    if (status === 404) {
      protectionStatus = "not_protected";
    } else {
      protectionStatus = "unknown";
      uncertaintyReason = `Unable to inspect classic branch protection (HTTP ${status ?? "error"}); fail closed when unsure.`;
    }
  }

  let rulesets: Array<{ type: string; rulesource?: string }> = [];
  try {
    const rulesRes = await octokit.request("GET /repos/{owner}/{repo}/rules/branches/{branch}", {
      owner,
      repo: repoName,
      branch: input.branch,
    });
    rulesets = rulesRes.data.map((r) => ({
      type: r.type,
      ...(r.ruleset_source ? { rulesource: r.ruleset_source } : {}),
    }));
    if (rulesets.length > 0 && protectionStatus === "not_protected") {
      protectionStatus = "protected";
    }
  } catch (err) {
    const status = typeof err === "object" && err !== null && "status" in err ? Number((err as { status?: number }).status) : undefined;
    if (status !== 404 && !uncertaintyReason) {
      protectionStatus = "unknown";
      uncertaintyReason = `Unable to inspect repository rulesets (HTTP ${status ?? "error"}); fail closed when unsure.`;
    }
  }

  return {
    repo: fullName,
    branch: input.branch,
    status: protectionStatus,
    required_status_checks: requiredStatusChecks,
    required_approving_review_count: requiredApprovingReviews,
    require_code_owner_reviews: requireCodeOwnerReviews,
    active_rulesets: rulesets,
    uncertainty_reason: uncertaintyReason,
  };
}

export function evaluateMergeDecision(input: {
  policy: MergePolicyConfig;
  eligibility: {
    eligible: boolean;
    blockers: string[];
    unknown_requirements: string[];
    head_sha?: string;
    approval_status?: string | null;
  };
  review_report?: { recommendation?: string; severity?: string };
  security_findings?: PrFinding[];
  conflict_status?: string;
}): {
  decision: MergeDecision;
  reason: string;
  applied_policy_rules: string[];
} {
  const { policy, eligibility, review_report, security_findings, conflict_status } = input;
  const appliedRules = [
    `merge_mode=${policy.merge_mode}`,
    `policy_version=${policy.policy_version}`,
    `require_linked_issue=${policy.require_linked_issue}`,
    `require_human_review=${policy.require_human_review}`,
    `high_risk_requires_review=${policy.high_risk_requires_review}`,
  ];

  const hasCriticalOrHighSecurity = (security_findings ?? []).some(
    (f) => f.severity === "critical" || f.severity === "high",
  );

  if (conflict_status === "conflicting") {
    return { decision: "hold", reason: "PR has merge conflicts with target branch", applied_policy_rules: appliedRules };
  }
  if (hasCriticalOrHighSecurity || review_report?.severity === "critical" || review_report?.severity === "high") {
    return {
      decision: "escalate_to_maintainer",
      reason: "High/critical security or correctness findings require maintainer review",
      applied_policy_rules: appliedRules,
    };
  }
  if (review_report?.recommendation === "request_changes") {
    return { decision: "hold", reason: "PR review recommended requesting changes", applied_policy_rules: appliedRules };
  }
  if (eligibility.unknown_requirements.length > 0) {
    return {
      decision: "escalate_to_maintainer",
      reason: `Fail-closed: unverified requirements (${eligibility.unknown_requirements.join("; ")})`,
      applied_policy_rules: appliedRules,
    };
  }
  if (policy.merge_mode === "approval_required" && eligibility.approval_status !== "approved") {
    return {
      decision: "escalate_to_maintainer",
      reason: "Policy requires explicit maintainer approval before merging",
      applied_policy_rules: appliedRules,
    };
  }
  if (!eligibility.eligible) {
    return {
      decision: "hold",
      reason: `Merge eligibility failed: ${eligibility.blockers.join("; ")}`,
      applied_policy_rules: appliedRules,
    };
  }

  return {
    decision: "merge",
    reason: "All GitHub protections, CI checks, and GitAdvent merge policy requirements passed",
    applied_policy_rules: appliedRules,
  };
}

export async function gatherPrEligibilityFacts(
  org: OrgContext,
  input: { owner?: string; repo: string; pr_number: number; policy: MergePolicyConfig },
) {
  const { pull_request: pr } = await getPrDetails(org, { owner: input.owner, repo: input.repo, pr_number: input.pr_number });
  const [tests, reviews, conflicts, protection] = await Promise.all([
    checkPrTests(org, { owner: input.owner, repo: input.repo, head_sha: pr.head_sha }),
    getPrReviews(org, { owner: input.owner, repo: input.repo, pr_number: input.pr_number }),
    checkMergeConflicts(org, { owner: input.owner, repo: input.repo, pr_number: input.pr_number, retry_if_unknown: true }),
    checkBranchProtection(org, { owner: input.owner, repo: input.repo, branch: pr.base_branch }),
  ]);

  return { pr, tests, reviews, conflicts, protection };
}
