/**
 * Standalone local Node entry (`pnpm dev:mcp`, reads `../../.env`).
 * Listens on `MCP_PORT`, `PORT`, or `8788` by default.
 */
import { serve } from "@hono/node-server";
import { app } from "./app";

const port = Number(process.env.MCP_PORT ?? process.env.PORT ?? 8788);
serve({ fetch: app.fetch, port }, () => {
  console.log(`GitAdvent Issue Maintainer MCP on http://localhost:${port}/mcp`);
  console.log(`GitAdvent PR Review & Merge MCP on http://localhost:${port}/mcp/pr-review`);
});
