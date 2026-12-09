import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { scheduling } from "@gitadvent/core";
import { registerPrompts } from "./prompts";
import { registerAnalysisTools } from "./tools/analysis";
import { registerDiscoveryTools } from "./tools/discovery";
import { registerMonitoringTools } from "./tools/monitoring";
import { registerSchedulingTools } from "./tools/scheduling";

/**
 * Builds a fresh stateless MCP server scoped to one authenticated GitAdvent org.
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
