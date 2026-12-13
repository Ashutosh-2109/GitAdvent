/**
 * Season lifecycle and challenge-calendar tools for the Issue Maintainer MCP (`/mcp`).
 * All writes verify target issues live on GitHub and delegate to `@gitadvent/core`
 * `scheduling` services shared with the Manage tab in `apps/api`.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { scheduling } from "@gitadvent/core";
import { ChallengeStatus, ChallengeType, Difficulty, SEASON_LENGTH, SeasonDefaults, SeasonStatus } from "@gitadvent/shared";
import { z } from "zod";
import { runTool } from "./helpers";

/**
 * Zod input schema for scheduling a single daily or season challenge.
 * Daily items require `difficulty` + `day_number` (or `unlock_at`); season items keep `difficulty` null.
 */
const ScheduleItemInput = z.object({
  owner: z.string().min(1).optional(),
  repo: z.string().min(1).describe('Repository name or "owner/repo"'),
  issue_number: z.number().int().positive(),
  type: ChallengeType.optional().describe('"daily" (default) or "season"'),
  difficulty: Difficulty.nullable().optional().describe("Required for daily challenges; null for season challenges"),
  day_number: z.number().int().min(1).max(SEASON_LENGTH.max).nullable().optional().describe("1-based season day for daily challenges"),
  unlock_at: z.string().datetime({ offset: true }).optional().describe("Optional explicit UTC/offset unlock timestamp"),
  claim_duration_minutes: z.number().int().min(15).max(7 * 24 * 60).optional(),
  max_claim_days: z.number().int().min(1).max(SEASON_LENGTH.max).optional(),
  auto_merge: z.boolean().optional(),
  summary: z.string().max(2000).optional(),
  classification_reason: z.string().max(2000).optional(),
  idempotency_key: z.string().max(128).optional(),
});

/**
 * Registers season and schedule management tools (`get_seasons`, `create_season`,
 * `schedule_issue`, `bulk_schedule_issues`, `get_scheduled_issues`,
 * `update_schedule`, `remove_scheduled_issue`) scoped to `org`.
 *
 * Note: `bulk_schedule_issues` defaults to `dry_run: true` so agents preview
 * validation and slot collisions before mutating the DB.
 */
export function registerSchedulingTools(server: McpServer, org: scheduling.OrgContext) {
  server.registerTool(
    "get_seasons",
    {
      title: "Get Seasons",
      description: "Lists GitAdvent seasons belonging to the authenticated organization.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        status: SeasonStatus.optional().describe("Optional filter: draft, active, or ended"),
      },
      outputSchema: {
        seasons: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            starts_on: z.string(),
            length_days: z.number().int(),
            unlock_time: z.string(),
            timezone: z.string(),
            status: SeasonStatus,
            defaults: SeasonDefaults,
          }),
        ),
      },
    },
    (args) => runTool(async () => ({ seasons: await scheduling.listSeasons(org.id, args) })),
  );

  server.registerTool(
    "create_season",
    {
      title: "Create Season",
      description:
        "Creates a GitAdvent season and its configuration for the authenticated organization. The result includes invite_code (XXXX-XXXX): give it to the maintainer to share, since only members who join with it can claim issues and appear on the leaderboard. The org's maintainers join automatically.",
      inputSchema: {
        name: z.string().min(1).max(120),
        starts_on: z.string().optional().describe("Start date YYYY-MM-DD in season timezone"),
        start_at: z.string().optional().describe("Alternative start ISO timestamp/date"),
        end_at: z.string().optional().describe("Alternative end ISO timestamp/date"),
        length_days: z.number().int().min(SEASON_LENGTH.min).max(SEASON_LENGTH.max).optional(),
        duration_days: z.number().int().min(SEASON_LENGTH.min).max(SEASON_LENGTH.max).optional(),
        unlock_time: z.string().optional().describe('Daily unlock wall-clock time "HH:MM" (default 18:00)'),
        daily_unlock_time: z.string().optional(),
        timezone: z.string().optional().describe('IANA timezone (default "Asia/Kolkata")'),
        status: z.enum(["draft", "active"]).optional().describe('Initial status ("draft" or "active")'),
        defaults: SeasonDefaults.optional(),
      },
    },
    (args) => runTool(() => scheduling.createSeason(org, args)),
  );

  server.registerTool(
    "schedule_issue",
    {
      title: "Schedule Issue",
      description: "Adds one open GitHub issue to a season's challenge calendar after verifying it on GitHub.",
      inputSchema: {
        season_id: z.string().uuid(),
        ...ScheduleItemInput.shape,
      },
    },
    (args) => runTool(() => scheduling.scheduleIssue(org, args, "agent")),
  );

  server.registerTool(
    "bulk_schedule_issues",
    {
      title: "Bulk Schedule Issues",
      description: "Validates and schedules multiple GitHub issues in one operation (defaults to dry_run=true preview).",
      inputSchema: {
        season_id: z.string().uuid(),
        items: z.array(ScheduleItemInput).min(1).max(50),
        dry_run: z.boolean().optional().describe("Preview validation without writing to DB (default true)"),
        idempotency_key: z.string().max(128).optional(),
      },
    },
    (args) => runTool(() => scheduling.bulkScheduleIssues(org, args, "agent")),
  );

  server.registerTool(
    "get_scheduled_issues",
    {
      title: "Get Scheduled Issues",
      description: "Lists challenges already planned for a season (including hidden future challenges).",
      annotations: { readOnlyHint: true },
      inputSchema: {
        season_id: z.string().uuid(),
        difficulty: Difficulty.optional(),
        status: ChallengeStatus.optional(),
        type: ChallengeType.optional(),
        day_from: z.number().int().min(1).max(SEASON_LENGTH.max).optional(),
        day_to: z.number().int().min(1).max(SEASON_LENGTH.max).optional(),
        include_hidden: z.boolean().optional().describe("Include challenges not yet unlocked (default true)"),
      },
    },
    (args) => runTool(() => scheduling.getScheduledIssues(org.id, args)),
  );

  server.registerTool(
    "update_schedule",
    {
      title: "Update Schedule",
      description: "Updates an existing scheduled challenge (day, unlock time, difficulty, claim duration, or auto_merge).",
      inputSchema: {
        schedule_id: z.string().uuid(),
        type: ChallengeType.optional(),
        difficulty: Difficulty.nullable().optional(),
        day_number: z.number().int().min(1).max(SEASON_LENGTH.max).nullable().optional(),
        unlock_at: z.string().datetime({ offset: true }).optional(),
        claim_duration_minutes: z.number().int().min(15).max(7 * 24 * 60).nullable().optional(),
        max_claim_days: z.number().int().min(1).max(SEASON_LENGTH.max).nullable().optional(),
        auto_merge: z.boolean().optional(),
        summary: z.string().max(2000).optional(),
        reason: z.string().max(500).optional(),
      },
    },
    (args) => runTool(() => scheduling.updateSchedule(org.id, args)),
  );

  server.registerTool(
    "remove_scheduled_issue",
    {
      title: "Remove Scheduled Issue",
      description: "Removes an unpublished challenge or cancels a published one if it has no live claim or awarded stars.",
      inputSchema: {
        schedule_id: z.string().uuid(),
        reason: z.string().max(500).optional(),
        dry_run: z.boolean().optional(),
      },
    },
    (args) => runTool(() => scheduling.removeScheduledIssue(org.id, args)),
  );
}
