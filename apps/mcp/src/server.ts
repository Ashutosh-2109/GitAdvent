import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { scheduling } from "@gitadvent/core";
import { registerPrompts, registerPrReviewPrompts } from "./prompts";
import { registerAnalysisTools } from "./tools/analysis";
import { registerDiscoveryTools } from "./tools/discovery";
import { registerMonitoringTools } from "./tools/monitoring";
import { registerPrDiscoveryTools } from "./tools/pr-discovery";
import { registerPrMergeTools } from "./tools/pr-merge";
import { registerPrReviewTools } from "./tools/pr-review";
import { registerSchedulingTools } from "./tools/scheduling";

/**
 * Builds a fresh stateless Issue Maintainer MCP server scoped to one org.
 */
export function createMcpServer(org: scheduling.OrgContext): McpServer {
  const server = new McpServer({
    name: "gitadvent-issue-maintainer",
    version: "0.1.0",
  });

  registerDiscoveryTools(server, org);
  registerAnalysisTools(server);
  registerSchedulingTools(server, org);
  registerMonitoringTools(server, org);
  registerPrompts(server, org.login);

  return server;
}

/**
 * Builds a fresh stateless PR Review & Merge Agent MCP server scoped to one org.
 */
export function createPrReviewMcpServer(org: scheduling.OrgContext): McpServer {
  const server = new McpServer({
    name: "gitadvent-pr-review-merge",
    version: "0.1.0",
  });

  registerPrDiscoveryTools(server, org);
  registerPrReviewTools(server, org);
  registerPrMergeTools(server, org);
  registerPrReviewPrompts(server, org.login);

  return server;
}
