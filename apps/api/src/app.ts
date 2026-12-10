/**
 * GitAdvent API (Dev A). Route map mirrors the contract in
 * packages/shared/src/api.ts — keep them in sync.
 * Handlers marked notImplemented are the Day-1 build list.
 */
import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { githubApp } from "@gitadvent/core";
import { notImplemented, requireSession, type AuthEnv } from "./http";
import { exchange } from "./routes/auth";
import { claim, release, renew } from "./routes/claims";
import { me, repoChallenges, today } from "./routes/reads";
import { calendar, leaderboard } from "./routes/seasons";

export const app = new Hono();

// The extension calls us from chrome-extension://<id>.
app.use("*", cors({ origin: (origin) => (origin.startsWith("chrome-extension://") ? origin : null) }));

app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse();
  // Message + stack only: Octokit errors carry request bodies and headers.
  console.error(err instanceof Error ? (err.stack ?? `${err.name}: ${err.message}`) : "non-Error thrown");
  return c.json({ code: "github_error", message: "Something went wrong" }, 500);
});

app.get("/health", (c) => c.json({ ok: true }));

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
member.get("/seasons/:id/leaderboard", leaderboard);
member.get("/seasons/:id/calendar", calendar);

// ---------- maintainers (also check org_roles) ----------
member.get("/seasons/:id/schedule", notImplemented("schedule"));
member.patch("/challenges/:id", notImplemented("patch challenge"));
member.delete("/challenges/:id", notImplemented("delete challenge"));
member.post("/orgs/:org/seasons", notImplemented("create season"));
member.patch("/seasons/:id", notImplemented("update season"));
member.post("/orgs/:org/api-keys", notImplemented("create api key"));

// ---------- GitHub webhooks ----------
app.post("/webhooks/github", async (c) => {
  const body = await c.req.text();
  const signature = c.req.header("x-hub-signature-256") ?? "";
  if (!(await githubApp().webhooks.verify(body, signature))) return c.json({ code: "forbidden", message: "Bad signature" }, 401);
  const event = c.req.header("x-github-event");
  const delivery = c.req.header("x-github-delivery");
  // TODO(Dev A): dedupe on webhook_deliveries(delivery_id), then dispatch:
  //   pull_request.opened|edited|reopened → evaluatePrLinked → star 1, claim pr_linked, mergePolicy.onPullRequestLinked
  //   pull_request.closed (merged)        → evaluatePrMerged → star 2, challenge merged
  //   pull_request.closed (not merged)    → release claim, reopen challenge (keep PR star)
  //   issues.closed                       → challenge closed
  //   installation*, installation_repositories → upsert orgs / repos
  console.log(`[webhook] ${event} ${delivery}`);
  return c.body(null, 202);
});

// ---------- cron ----------
app.post("/cron/sweep", notImplemented("sweep"));

// Mounted last: member's requireSession runs on "*", so anything registered
// after this line (webhooks, cron) would be rejected as unauthenticated.
app.route("/", member);
