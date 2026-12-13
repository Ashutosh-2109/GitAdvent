/**
 * Read-only pull request discovery tools for the PR Review & Merge MCP (`/mcp/pr-review`).
 * Fetches PR metadata, diffs, commits, and reviews using the org's GitHub App
 * installation token via `@gitadvent/core` (`mergeAgent`).
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { mergeAgent, type scheduling } from "@gitadvent/core";
import { z } from "zod";
import { runTool } from "./helpers";

/**
 * Registers PR inspection tools (`list_open_prs`, `get_pr_details`, `get_pr_diff`,
 * `get_pr_commits`, `get_pr_reviews`) scoped to `org`.
 * `get_pr_reviews` separates human approvals/change-requests from bot/AI reviews
 * so policy checks never mistake AI feedback for human sign-off.
 */
export function registerPrDiscoveryTools(server: McpServer, org: scheduling.OrgContext) {
  server.registerTool(
    "list_open_prs",
    {
      title: "List Open Pull Requests",
      description: "Lists open pull requests in an authorized repository, with optional filters and pagination.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        author: z.string().min(1).optional().describe("Filter by PR author login"),
        labels: z.array(z.string().min(1)).max(20).optional().describe("Filter by label names"),
        since: z.string().datetime({ offset: true }).optional().describe("Only PRs updated at or after this ISO timestamp"),
        page: z.number().int().min(1).optional(),
        per_page: z.number().int().min(1).max(100).optional(),
      },
    },
    (args) => runTool(() => mergeAgent.listOpenPrs(org, args)),
  );

  server.registerTool(
    "get_pr_details",
    {
      title: "Get Pull Request Details",
      description: "Retrieves PR metadata, author, source/target branches, linked issues, state, mergeability, and URL.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
      },
    },
    (args) => runTool(() => mergeAgent.getPrDetails(org, args)),
  );

  server.registerTool(
    "get_pr_diff",
    {
      title: "Get Pull Request Diff",
      description: "Retrieves changed files and bounded patches/diffs for a pull request (paginated).",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
        page: z.number().int().min(1).optional(),
        per_page: z.number().int().min(1).max(100).optional(),
        max_patch_chars: z.number().int().min(200).max(12000).optional(),
      },
    },
    (args) => runTool(() => mergeAgent.getPrDiff(org, args)),
  );

  server.registerTool(
    "get_pr_commits",
    {
      title: "Get Pull Request Commits",
      description: "Retrieves commits associated with a pull request.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
        page: z.number().int().min(1).optional(),
        per_page: z.number().int().min(1).max(100).optional(),
      },
    },
    (args) => runTool(() => mergeAgent.getPrCommits(org, args)),
  );

  server.registerTool(
    "get_pr_reviews",
    {
      title: "Get Pull Request Reviews",
      description: "Retrieves existing reviews and review comments, separating human approvals from AI/bot reviews.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        pr_number: z.number().int().positive(),
        page: z.number().int().min(1).optional(),
        per_page: z.number().int().min(1).max(100).optional(),
      },
    },
    (args) => runTool(() => mergeAgent.getPrReviews(org, args)),
  );
}
