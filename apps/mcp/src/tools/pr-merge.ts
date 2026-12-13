/**
 * Policy-gated PR action, merge-policy config, and audit tools for `/mcp/pr-review`.
 * `merge_pull_request` and `close_pull_request` fail closed: every live GitHub
 * protection/CI check, `expected_head_sha` guard, and `merge_policies` rule must
 * pass before GitHub is mutated, and all decisions are logged to `merge_agent_activity`.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { mergeAgent, type scheduling } from "@gitadvent/core";
import { z } from "zod";
import { runTool } from "./helpers";

/** GitHub merge strategies configurable in `merge_policies.allowed_merge_methods`. */
const MergeMethodSchema = z.enum(["merge", "squash", "rebase"]);

/**
 * Registers PR execution, feedback, policy, and audit tools (`merge_pull_request`,
 * `request_pr_changes`, `add_pr_comment`, `close_pull_request`, `get_merge_policy`,
 * `update_merge_policy`, `get_pending_merge_approvals`, `get_merge_agent_activity`)
 * scoped to `org`.
 */
export function registerPrMergeTools(server: McpServer, org: scheduling.OrgContext) {
  server.registerTool(
    "merge_pull_request",
    {
      title: "Merge Pull Request",
      description:
        "Rechecks latest head SHA, GitHub protections, CI checks, and maintainer merge policy before merging a PR. Fails closed if requirements or approvals are missing.",
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
        merge_method: MergeMethodSchema.optional().describe("Allowed method: merge, squash, or rebase"),
        expected_head_sha: z.string().min(7).optional().describe("Fail if PR head SHA changed since review"),
        commit_title: z.string().max(256).optional(),
        commit_message: z.string().max(4000).optional(),
      },
    },
    (args) => runTool(() => mergeAgent.mergePullRequest(org, args)),
  );

  server.registerTool(
    "request_pr_changes",
    {
      title: "Request PR Changes",
      description: "Submits an AI-attributed request-changes review with actionable feedback.",
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
        summary: z.string().min(1).max(6000),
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
    (args) =>
      runTool(() =>
        mergeAgent.submitPrReview(org, {
          owner: args.owner,
          repo: args.repo,
          pr_number: args.pr_number,
          action: "REQUEST_CHANGES",
          body: args.summary,
          comments: args.comments,
        }),
      ),
  );

  server.registerTool(
    "add_pr_comment",
    {
      title: "Add Pull Request Comment",
      description: "Posts a comment on a PR explaining findings or next steps (supports idempotency_key deduplication).",
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
        body: z.string().min(1).max(6000),
        idempotency_key: z.string().max(128).optional(),
      },
    },
    (args) => runTool(() => mergeAgent.addPrComment(org, args)),
  );

  server.registerTool(
    "close_pull_request",
    {
      title: "Close Pull Request",
      description: "Closes a PR only when allowed by maintainer policy or authorized by a verified maintainer.",
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
        reason: z.string().min(5).max(1000),
        maintainer_login: z.string().min(1).optional().describe("Verified org maintainer login authorizing closure"),
      },
    },
    (args) => runTool(() => mergeAgent.closePullRequest(org, args)),
  );

  server.registerTool(
    "get_merge_policy",
    {
      title: "Get Merge Policy",
      description: "Retrieves the maintainer's selected merge mode and configured policy rules (repo override or org default).",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).optional().describe("Optional repo to look up repository-specific policy override"),
      },
    },
    (args) => runTool(async () => ({ policy: await mergeAgent.getMergePolicy(org, args) })),
  );

  server.registerTool(
    "update_merge_policy",
    {
      title: "Update Merge Policy",
      description: "Updates merge mode, allowed methods, restrictions, and approval requirements (requires verified maintainer authorization).",
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).optional().describe("Optional repo for repository-specific policy override"),
        merge_mode: z.enum(["approval_required", "autonomous"]).optional(),
        allowed_merge_methods: z.array(MergeMethodSchema).min(1).max(3).optional(),
        required_ci_checks: z.array(z.string().min(1)).max(30).optional(),
        require_linked_issue: z.boolean().optional(),
        require_human_review: z.boolean().optional(),
        high_risk_requires_review: z.boolean().optional(),
        allow_close_pr: z.boolean().optional(),
        allowed_repositories: z.array(z.string().min(1)).max(100).optional(),
        max_changed_files: z.number().int().positive().nullable().optional(),
        max_diff_size: z.number().int().positive().nullable().optional(),
        maintainer_login: z.string().min(1).optional(),
        confirm_maintainer_authorization: z.boolean().optional(),
      },
    },
    (args) => runTool(() => mergeAgent.updateMergePolicy(org, args)),
  );

  server.registerTool(
    "get_pending_merge_approvals",
    {
      title: "Get Pending Merge Approvals",
      description: "Lists pull requests awaiting maintainer approval in approval_required mode.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        repo: z.string().min(1).optional(),
        status: z.enum(["pending", "approved", "rejected", "expired"]).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    (args) => runTool(() => mergeAgent.getPendingMergeApprovals(org, args)),
  );

  server.registerTool(
    "get_merge_agent_activity",
    {
      title: "Get Merge Agent Activity",
      description: "Retrieves the PR agent's audit log of review decisions, approval requests, and merge attempts.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        repo: z.string().min(1).optional(),
        pr_number: z.number().int().positive().optional(),
        outcome: z.enum(["success", "blocked", "failed", "pending_approval"]).optional(),
        since: z.string().datetime({ offset: true }).optional(),
        until: z.string().datetime({ offset: true }).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    (args) => runTool(() => mergeAgent.getMergeAgentActivity(org, args)),
  );
}
