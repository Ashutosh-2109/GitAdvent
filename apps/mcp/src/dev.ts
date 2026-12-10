/** Local dev server: `pnpm dev:mcp` (reads ../../.env). */
import { serve } from "@hono/node-server";
import { app } from "./app";

const port = Number(process.env.MCP_PORT ?? process.env.PORT ?? 8788);
serve({ fetch: app.fetch, port }, () => {
  console.log(`GitAdvent Issue Maintainer MCP on http://localhost:${port}/mcp`);
  console.log(`GitAdvent PR Review & Merge MCP on http://localhost:${port}/mcp/pr-review`);
});
