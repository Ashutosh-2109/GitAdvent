/** Local dev server: `pnpm dev:mcp` (reads ../../.env). */
import { serve } from "@hono/node-server";
import { app } from "./app";

const port = Number(process.env.MCP_PORT ?? process.env.PORT ?? 8788);
serve({ fetch: app.fetch, port }, () => {
  console.log(`GitAdvent MCP on http://localhost:${port}/mcp`);
});
