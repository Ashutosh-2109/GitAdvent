/**
 * GitAdvent Issue Maintainer MCP server (Streamable HTTP at /mcp).
 * Stateless transport per request so it deploys cleanly on Vercel serverless
 * and runs locally via @hono/node-server.
 */
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateApiKey, type AuthenticatedOrg } from "@gitadvent/core";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { createMcpServer } from "./server";

type McpEnv = { Variables: { auth: AuthenticatedOrg } };

export const app = new Hono<McpEnv>();

app.use(
  "/mcp",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "mcp-session-id", "mcp-protocol-version"],
    exposeHeaders: ["mcp-session-id"],
  }),
);

app.get("/health", (c) => c.json({ ok: true, service: "gitadvent-mcp" }));

app.use("/mcp", async (c, next) => {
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
});

app.post("/mcp", async (c) => {
  const { org } = c.get("auth");
  const server = createMcpServer(org);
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
});

app.all("/mcp", (c) => {
  return c.json(
    {
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed on stateless /mcp endpoint; use POST." },
      id: null,
    },
    405,
    { Allow: "POST, OPTIONS" },
  );
});
