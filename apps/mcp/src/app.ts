/**
 * GitAdvent MCP servers (Streamable HTTP, stateless for Vercel & Node):
 *   - /mcp (alias /mcp/maintainer): Issue Maintainer MCP
 *   - /mcp/pr-review:               PR Review & Merge Agent MCP
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateApiKey, type AuthenticatedOrg, type scheduling } from "@gitadvent/core";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { createMcpServer, createPrReviewMcpServer } from "./server";

type McpEnv = { Variables: { auth: AuthenticatedOrg } };

export const app = new Hono<McpEnv>();

/**
 * Hono middleware allowing cross-origin browser/inspector MCP clients.
 * `mcp-session-id` and `mcp-protocol-version` are required by the MCP Streamable HTTP spec.
 */
const corsMiddleware = cors({
  origin: "*",
  allowMethods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowHeaders: ["Content-Type", "Authorization", "mcp-session-id", "mcp-protocol-version"],
  exposeHeaders: ["mcp-session-id"],
});

app.use("/mcp", corsMiddleware);
app.use("/mcp/*", corsMiddleware);

/** Health probe used by deployment checks to confirm both MCP endpoints are mounted. */
app.get("/health", (c) =>
  c.json({ ok: true, service: "gitadvent-mcp", endpoints: ["/mcp", "/mcp/pr-review"] }),
);

/**
 * Authenticates `Authorization: Bearer <api-key>` via SHA-256 lookup in `api_keys`
 * and stores the owning organization context on Hono context for downstream tools.
 */
async function requireApiKey(c: Context<McpEnv>, next: () => Promise<void>) {
  // Let CORS preflight succeed without credentials; auth runs on actual RPC POSTs.
  if (c.req.method === "OPTIONS") return await next();

  const header = c.req.header("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  const rawKey = match?.[1]?.trim();

  if (!rawKey) {
    return c.json(
      { error: "unauthorized", message: "Missing Authorization: Bearer <api-key> header" },
      401,
      { "WWW-Authenticate": "Bearer" },
    );
  }

  let auth: AuthenticatedOrg | null = null;
  try {
    auth = await authenticateApiKey(rawKey);
  } catch (err) {
    console.error("[mcp] auth lookup failed:", err);
    return c.json({ error: "internal_error", message: "Authentication check failed" }, 500);
  }

  if (!auth) {
    return c.json(
      { error: "unauthorized", message: "Invalid or revoked API key" },
      401,
      { "WWW-Authenticate": "Bearer" },
    );
  }

  c.set("auth", auth);
  await next();
}

app.use("/mcp", requireApiKey);
app.use("/mcp/*", requireApiKey);

/**
 * Dispatches one JSON-RPC request in stateless mode: builds an org-scoped `McpServer`
 * and `WebStandardStreamableHTTPServerTransport` per request so serverless deploys
 * require no shared in-memory session store, then closes both cleanly.
 */
async function handleStatelessMcp(c: Context<McpEnv>, buildServer: (org: scheduling.OrgContext) => McpServer) {
  const { org } = c.get("auth");
  const server = buildServer(org);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    return await transport.handleRequest(c.req.raw);
  } finally {
    await Promise.allSettled([transport.close(), server.close()]);
  }
}

/** Rejects non-POST HTTP methods (e.g. GET SSE streams) since this endpoint runs statelessly. */
function methodNotAllowed(c: Context) {
  return c.json(
    {
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed on stateless /mcp endpoint; use POST." },
      id: null,
    },
    405,
    { Allow: "POST, OPTIONS" },
  );
}

app.post("/mcp", (c) => handleStatelessMcp(c, createMcpServer));
app.post("/mcp/maintainer", (c) => handleStatelessMcp(c, createMcpServer));
app.post("/mcp/pr-review", (c) => handleStatelessMcp(c, createPrReviewMcpServer));

app.all("/mcp", methodNotAllowed);
app.all("/mcp/*", methodNotAllowed);
