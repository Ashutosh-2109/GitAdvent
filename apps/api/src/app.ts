/**
 * GitAdvent API (Dev A). Route map mirrors the contract in
 * packages/shared/src/api.ts — keep them in sync.
 */
import { app as mcp } from "@gitadvent/mcp/app";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { requireSession, type AuthEnv } from "./http";
import { exchange } from "./routes/auth";
import { claim, release, renew } from "./routes/claims";
import { sweep } from "./routes/cron";
import { createApiKey, createSeason, deleteChallenge, listSeasons, patchChallenge, patchSeason, rotateInviteCode, schedule } from "./routes/manage";
import { me, repoChallenges, today } from "./routes/reads";
import { calendar, join, leaderboard } from "./routes/seasons";
import { githubWebhook } from "./routes/webhooks";

export const app = new Hono();

// The extension calls us from chrome-extension://<id>. /mcp answers its own
// CORS (any origin) in apps/mcp, so it skips this one.
const extensionCors = cors({ origin: (origin) => (origin.startsWith("chrome-extension://") ? origin : null) });
app.use("*", (c, next) => (isMcpPath(c.req.path) ? next() : extensionCors(c, next)));

app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse();
  // Message + stack only: Octokit errors carry request bodies and headers.
  console.error(err instanceof Error ? (err.stack ?? `${err.name}: ${err.message}`) : "non-Error thrown");
  return c.json({ code: "github_error", message: "Something went wrong" }, 500);
});

app.get("/health", (c) => c.json({ ok: true }));

// ---------- MCP servers for maintainers' agents (apps/mcp) ----------
// /mcp (Issue Maintainer) and /mcp/pr-review, with their own API-key auth.
// After /health (apps/mcp has one too; ours wins) and before member, whose
// requireSession would answer /mcp with "Sign in with GitHub first".
app.route("/", mcp);

// ---------- auth ----------
app.post("/auth/github/exchange", exchange);

// ---------- member (signed in) ----------
const member = new Hono<AuthEnv>().use(requireSession);
member.get("/me", me);
member.get("/orgs/:org/today", today);
member.get("/repos/:owner/:repo/challenges", repoChallenges);
member.post("/challenges/:id/claim", claim);
member.post("/claims/:id/renew", renew);
member.post("/claims/:id/release", release);
member.post("/seasons/join", join);
member.get("/seasons/:id/leaderboard", leaderboard);
member.get("/seasons/:id/calendar", calendar);

// ---------- maintainers (each handler checks org_roles → 403) ----------
member.get("/seasons/:id/schedule", schedule);
member.patch("/challenges/:id", patchChallenge);
member.delete("/challenges/:id", deleteChallenge);
member.get("/orgs/:org/seasons", listSeasons);
member.post("/orgs/:org/seasons", createSeason);
member.patch("/seasons/:id", patchSeason);
member.post("/seasons/:id/invite-code", rotateInviteCode);
member.post("/orgs/:org/api-keys", createApiKey);

// ---------- GitHub webhooks ----------
app.post("/webhooks/github", githubWebhook);

// ---------- cron ----------
app.post("/cron/sweep", sweep);

// Mounted last: member's requireSession runs on "*", so anything registered
// after this line (webhooks, cron, mcp) would be rejected as unauthenticated.
app.route("/", member);

function isMcpPath(path: string) {
  return path === "/mcp" || path.startsWith("/mcp/");
}
