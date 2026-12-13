/**
 * Season health, drift-detection, and conflict-resolution tools for the Issue
 * Maintainer MCP (`/mcp`).
 * Read tools inspect DB state (plus live GitHub in `check_issue_status`) without
 * triggering claim mutations—expiry side effects belong to `POST /cron/sweep`.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { scheduling } from "@gitadvent/core";
import { Difficulty } from "@gitadvent/shared";
import { z } from "zod";
import { runTool } from "./helpers";

/**
 * Registers season monitoring tools (`get_season_status`, `get_unclaimed_issues`,
 * `get_expired_claims`, `check_issue_status`, `reschedule_conflicts`) scoped to `org`.
 * `reschedule_conflicts` defaults to `strategy: "suggest_only"` and `dry_run: true`.
 */
export function registerMonitoringTools(server: McpServer, org: scheduling.OrgContext) {
  server.registerTool(
    "get_season_status",
    {
      title: "Get Season Status",
      description: "Returns the season's overall progress, published/upcoming counts, difficulty breakdown, claims, and stars.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        season_id: z.string().uuid(),
      },
    },
    (args) => runTool(() => scheduling.getSeasonStatus(org.id, args.season_id)),
  );

  server.registerTool(
    "get_unclaimed_issues",
    {
      title: "Get Unclaimed Issues",
      description: "Finds unlocked, open challenges in a season that currently have no active claim.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        season_id: z.string().uuid(),
        older_than_minutes: z.number().int().min(0).optional().describe("Only include challenges unclaimed for at least N minutes"),
        difficulty: Difficulty.optional(),
      },
    },
    (args) => runTool(() => scheduling.getUnclaimedIssues(org.id, args)),
  );

  server.registerTool(
    "get_expired_claims",
    {
      title: "Get Expired Claims",
      description: "Lists active claims whose reservation expiry time has passed (read-only; does not mutate claim state).",
      annotations: { readOnlyHint: true },
      inputSchema: {
        season_id: z.string().uuid().optional(),
        before: z.string().datetime({ offset: true }).optional().describe("Cutoff timestamp (defaults to now)"),
      },
    },
    (args) => runTool(() => scheduling.getExpiredClaims(org.id, args)),
  );

  server.registerTool(
    "check_issue_status",
    {
      title: "Check Issue Status",
      description: "Checks the live GitHub state of an issue and compares it with any scheduled challenge record.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        owner: z.string().min(1).optional(),
        repo: z.string().min(1).describe('Repository name or "owner/repo"'),
        issue_number: z.number().int().positive(),
        season_id: z.string().uuid().optional(),
      },
    },
    (args) => runTool(() => scheduling.checkIssueStatus(org, args)),
  );

  server.registerTool(
    "reschedule_conflicts",
    {
      title: "Reschedule Conflicts",
      description: "Detects duplicate/invalid/closed scheduling conflicts and suggests or applies a resolution.",
      inputSchema: {
        season_id: z.string().uuid(),
        conflict_ids: z.array(z.string()).optional(),
        strategy: z.enum(["suggest_only", "apply"]).optional().describe('Defaults to "suggest_only"'),
        dry_run: z.boolean().optional().describe("Defaults to true"),
        check_github: z.boolean().optional().describe("Also recheck open challenges against GitHub API"),
      },
    },
    (args) => runTool(() => scheduling.rescheduleConflicts(org, args)),
  );
}
