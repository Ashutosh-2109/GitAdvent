/**
 * Code review, CI verification, and merge-readiness tools for the PR Review & Merge MCP (`/mcp/pr-review`).
 * Combines deterministic static analysis on PR diffs with live GitHub check runs,
 * branch protection lookups (failing closed on uncertainty), and policy evaluation.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { mergeAgent, type scheduling } from "@gitadvent/core";
import { z } from "zod";
import { runTool } from "./helpers";

/** Normalized file-diff payload produced by `get_pr_diff` and consumed by PR analyzers. */
const DiffFileSchema = z.object({
  filename: z.string().min(1),
  status: z.string().min(1),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  changes: z.number().int().nonnegative(),
  patch: z.string().nullable(),
  patch_truncated: z.boolean().default(false),
});

/** Structured review finding schema passed between analysis tools and `generate_pr_review` / `evaluate_merge_decision`. */
const FindingSchema = z.object({
  file: z.string(),
  line_hint: z.string().optional(),
  severity: z.enum(["low", "medium", "high", "critical"]),
  category: z.string(),
  explanation: z.string(),
  impact: z.string().optional(),
});

/**
 * Registers PR analysis, AI-attributed review submission, conflict/protection checks,
 * eligibility aggregation, and `evaluate_merge_decision` scoped to `org`.
 */
export function registerPrReviewTools(server: McpServer, org: scheduling.OrgContext) {
  server.registerTool(
    "analyze_pr_changes",
    {
      title: "Analyze PR Changes",
      description: "Analyzes changed files and diffs for potential bugs, regressions, sensitive file edits, and risks.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        pr: z
          .object({
            title: z.string().optional(),
            body: z.string().nullable().optional(),
            base_branch: z.string().optional(),
            head_branch: z.string().optional(),
          })
          .optional(),
        files: z.array(DiffFileSchema).min(1).max(100),
        repository_context: z.object({ conventions: z.string().optional() }).optional(),
      },
    },
    (args) => runTool(() => mergeAgent.analyzePrChanges(args)),
  );

  server.registerTool(
    "check_pr_quality",
    {
      title: "Check PR Quality",
      description: "Evaluates readability, maintainability, test presence, and debug-log hygiene.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        files: z.array(DiffFileSchema).min(1).max(100),
        coding_standards: z.string().optional(),
      },
    },
    (args) => runTool(() => mergeAgent.checkPrQuality(args)),
  );

  server.registerTool(
    "check_pr_security",
    {
      title: "Check PR Security",
      description: "Scans diff additions for exposed secrets, dangerous sinks, SQL interpolation, or sensitive files.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        files: z.array(DiffFileSchema).min(1).max(100),
      },
    },
    (args) => runTool(() => mergeAgent.checkPrSecurity(args)),
  );

  server.registerTool(
    "check_pr_tests",
    {
      title: "Check PR CI Tests",
      description: "Retrieves live GitHub Check Runs and commit statuses for a PR or head SHA.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive().optional(),
        head_sha: z.string().min(7).optional(),
      },
    },
    (args) => runTool(() => mergeAgent.checkPrTests(org, args)),
  );

  server.registerTool(
    "generate_pr_review",
    {
      title: "Generate PR Review Report",
      description: "Combines PR findings and CI status into a structured review recommendation.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        pr: z.object({
          number: z.number().int().positive(),
          title: z.string().min(1),
          head_sha: z.string().optional(),
        }),
        test_results: z
          .object({
            overall_status: z.string(),
            failing_checks: z.array(z.string()).optional(),
            pending_checks: z.array(z.string()).optional(),
          })
          .optional(),
        analysis_findings: z.array(FindingSchema).optional(),
        quality_findings: z.array(FindingSchema).optional(),
        security_findings: z.array(FindingSchema).optional(),
      },
    },
    (args) => runTool(() => mergeAgent.generatePrReview(args)),
  );

  server.registerTool(
    "submit_pr_review",
    {
      title: "Submit PR Review",
      description: "Submits an AI-attributed GitHub review on a PR (never impersonates a human reviewer).",
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
        action: z.enum(["APPROVE", "REQUEST_CHANGES", "COMMENT"]),
        body: z.string().min(1).max(6000),
        comments: z
          .array(
            z.object({
              path: z.string().min(1),
              line: z.number().int().positive(),
              body: z.string().min(1).max(2000),
            }),
          )
          .max(30)
          .optional(),
      },
    },
    (args) => runTool(() => mergeAgent.submitPrReview(org, args)),
  );

  server.registerTool(
    "check_merge_conflicts",
    {
      title: "Check Merge Conflicts",
      description: "Checks GitHub mergeability and conflict status for a PR against its target branch.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
        retry_if_unknown: z.boolean().optional(),
      },
    },
    (args) => runTool(() => mergeAgent.checkMergeConflicts(org, args)),
  );

  server.registerTool(
    "check_branch_protection",
    {
      title: "Check Branch Protection",
      description: "Retrieves branch protection and ruleset requirements; reports uncertainty rather than assuming none exist.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        branch: z.string().min(1),
      },
    },
    (args) => runTool(() => mergeAgent.checkBranchProtection(org, args)),
  );

  server.registerTool(
    "check_merge_eligibility",
    {
      title: "Check Merge Eligibility",
      description: "Evaluates whether live GitHub checks, reviews, conflicts, linked issues, and GitAdvent merge policy are satisfied.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
        schedule_id: z.string().uuid().optional(),
      },
    },
    (args) => runTool(() => mergeAgent.checkMergeEligibility(org, args)),
  );

  server.registerTool(
    "evaluate_merge_decision",
    {
      title: "Evaluate Merge Decision",
      description: "Applies maintainer merge policy to eligibility and review evidence and returns merge, hold, or escalate_to_maintainer.",
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
        review_report: z
          .object({
            summary: z.string().optional(),
            recommendation: z.string().optional(),
            severity: z.string().optional(),
          })
          .optional(),
        security_findings: z.array(FindingSchema).optional(),
        queue_for_approval: z.boolean().optional().describe("If approval_required mode escalates, add PR to pending approvals queue"),
      },
    },
    (args) =>
      runTool(async () => {
        const policy = await mergeAgent.getMergePolicy(org, { owner: args.owner, repo: args.repo });
        const eligibility = await mergeAgent.checkMergeEligibility(org, {
          owner: args.owner,
          repo: args.repo,
          pr_number: args.pr_number,
        });
        const decision = mergeAgent.evaluateMergeDecision({
          policy,
          eligibility,
          review_report: args.review_report,
          security_findings: args.security_findings,
          conflict_status: eligibility.conflict_status,
        });

        // Queue only when approval_required mode escalated and this head SHA isn't already approved.
        let approvalId = eligibility.approval_id;
        if (
          args.queue_for_approval &&
          decision.decision === "escalate_to_maintainer" &&
          policy.merge_mode === "approval_required" &&
          eligibility.approval_status !== "approved"
        ) {
          const { pull_request: pr } = await mergeAgent.getPrDetails(org, {
            owner: args.owner,
            repo: args.repo,
            pr_number: args.pr_number,
          });
          const pending = await mergeAgent.ensurePendingApprovalRecord(org, {
            repoFullName: eligibility.repo,
            prNumber: args.pr_number,
            headSha: eligibility.head_sha,
            prUrl: pr.html_url,
            reviewSummary: args.review_report?.summary ?? decision.reason,
            recommendation: args.review_report?.recommendation ?? decision.decision,
            blockers: eligibility.blockers,
          });
          approvalId = pending.id;
        }

        // Persist every merge decision outcome for auditability via get_merge_agent_activity.
        await mergeAgent.recordMergeActivity({
          org_id: org.id,
          repo_full_name: eligibility.repo,
          pr_number: args.pr_number,
          head_sha: eligibility.head_sha,
          actor: "pr-review-agent",
          action: "evaluate_merge_decision",
          decision: decision.decision,
          outcome: decision.decision === "merge" ? "success" : decision.decision === "escalate_to_maintainer" ? "pending_approval" : "blocked",
          policy_version: policy.policy_version,
          approval_id: approvalId,
          details: { reason: decision.reason, blockers: eligibility.blockers },
        });

        return {
          repo: eligibility.repo,
          pr_number: args.pr_number,
          head_sha: eligibility.head_sha,
          ...decision,
          approval_id: approvalId,
          eligibility,
        };
      }),
  );
}
