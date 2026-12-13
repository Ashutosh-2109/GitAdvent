/**
 * Read-only GitHub discovery tools for the Issue Maintainer MCP (`/mcp`).
 * Every call enforces org isolation (`assertOrgOwner`) and authenticates via
 * the organization's GitHub App installation token (`@gitadvent/core`).
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { scheduling } from "@gitadvent/core";
import { z } from "zod";
import { runTool } from "./helpers";

/**
 * Registers repository and issue discovery tools (`list_org_repos`,
 * `list_open_issues`, `get_issue_details`, `get_repository_info`,
 * `get_issue_activity`) scoped to `org`.
 */
export function registerDiscoveryTools(server: McpServer, org: scheduling.OrgContext) {
  server.registerTool(
    "list_org_repos",
    {
      title: "List Organization Repositories",
      description: "Lists repositories available to the configured GitHub organization or installation.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional().describe("GitHub organization login (must match your authorized org)"),
        page: z.number().int().min(1).optional().describe("Page number (1-based)"),
        per_page: z.number().int().min(1).max(100).optional().describe("Repositories per page (max 100)"),
        visibility: z.enum(["all", "public", "private"]).optional().describe("Visibility filter"),
        include_archived: z.boolean().optional().describe("Include archived repositories (default false)"),
      },
    },
    (args) => runTool(() => scheduling.listOrgRepos(org, args)),
  );

  server.registerTool(
    "list_open_issues",
    {
      title: "List Open Issues",
      description: "Lists open issues in a repository (excluding pull requests), with optional filters and pagination.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional().describe("GitHub organization login (defaults to authorized org)"),
        repo: z.string().min(1).describe('Repository name (e.g. "campus-app") or "owner/repo"'),
        labels: z.array(z.string().min(1)).max(20).optional().describe("Filter by label names"),
        assignee: z.string().min(1).optional().describe("Filter by assignee login"),
        since: z.string().datetime({ offset: true }).optional().describe("Only issues updated at or after this ISO timestamp"),
        page: z.number().int().min(1).optional().describe("Page number (1-based)"),
        per_page: z.number().int().min(1).max(100).optional().describe("Items per page (max 100)"),
      },
    },
    (args) => runTool(() => scheduling.listOpenIssues(org, args)),
  );

  server.registerTool(
    "get_issue_details",
    {
      title: "Get Issue Details",
      description: "Retrieves the full details and paginated comments of a specific GitHub issue.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional().describe("GitHub organization login (defaults to authorized org)"),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        issue_number: z.number().int().positive().describe("GitHub issue number"),
        comments_limit: z.number().int().min(1).max(50).optional().describe("Max comments per page (default 20, max 50)"),
        comments_page: z.number().int().min(1).optional().describe("Comments page number"),
      },
    },
    (args) => runTool(() => scheduling.getIssueDetails(org, args)),
  );

  server.registerTool(
    "get_repository_info",
    {
      title: "Get Repository Info",
      description: "Retrieves repository metadata needed for discovery and scheduling.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional().describe("GitHub organization login (defaults to authorized org)"),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
      },
    },
    (args) => runTool(async () => ({ repository: await scheduling.getRepositoryInfo(org, args) })),
  );

  server.registerTool(
    "get_issue_activity",
    {
      title: "Get Issue Activity",
      description: "Retrieves relevant issue events and comments to understand recent activity.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional().describe("GitHub organization login (defaults to authorized org)"),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        issue_number: z.number().int().positive().describe("GitHub issue number"),
        since: z.string().datetime({ offset: true }).optional().describe("Only events at or after this ISO timestamp"),
        include_comments: z.boolean().optional().describe("Include issue comments in the activity feed (default true)"),
        page: z.number().int().min(1).optional(),
        per_page: z.number().int().min(1).max(100).optional(),
      },
    },
    (args) => runTool(() => scheduling.getIssueActivity(org, args)),
  );
}
