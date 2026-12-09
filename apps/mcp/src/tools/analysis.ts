import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { scheduling } from "@gitadvent/core";
import { Difficulty } from "@gitadvent/shared";
import { z } from "zod";
import { runTool } from "./helpers";

const IssuePayload = z.object({
  number: z.number().int().positive().optional(),
  title: z.string().min(1),
  body: z.string().nullable().optional(),
  labels: z.array(z.string()).optional(),
  comments_count: z.number().int().nonnegative().optional(),
  html_url: z.string().optional(),
});

const RepoContextPayload = z.object({
  full_name: z.string().optional(),
  language: z.string().nullable().optional(),
  default_branch: z.string().optional(),
});

export function registerAnalysisTools(server: McpServer) {
  server.registerTool(
    "analyze_issue",
    {
      title: "Analyze Issue",
      description: "Assesses an issue's complexity, dependencies, required skills, and estimated effort.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        issue: IssuePayload,
        repository_context: RepoContextPayload.optional(),
        analysis_rubric_version: z.string().optional(),
      },
    },
    (args) => runTool(() => scheduling.analyzeIssue(args)),
  );

  server.registerTool(
    "classify_issue",
    {
      title: "Classify Issue Difficulty",
      description: "Assigns an Easy, Medium, or Hard difficulty level using the agreed GitAdvent rubric.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        issue: IssuePayload,
        rubric_version: z.string().optional(),
      },
    },
    (args) => runTool(() => scheduling.classifyIssue(args)),
  );

  server.registerTool(
    "generate_issue_summary",
    {
      title: "Generate Issue Summary",
      description: "Creates a clear, beginner-friendly explanation of an issue without inventing unstated requirements.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        issue: IssuePayload,
        difficulty: Difficulty.optional(),
        repository_context: RepoContextPayload.optional(),
      },
    },
    (args) => runTool(() => scheduling.generateIssueSummary(args)),
  );

  server.registerTool(
    "validate_issue_quality",
    {
      title: "Validate Issue Quality",
      description: "Checks whether an issue is clear and actionable enough to become a GitAdvent challenge.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        issue: IssuePayload,
        quality_rules: z
          .object({
            min_body_chars: z.number().int().min(0).max(5000).optional(),
            require_acceptance_criteria: z.boolean().optional(),
          })
          .optional(),
      },
    },
    (args) => runTool(() => scheduling.validateIssueQuality(args)),
  );
}
