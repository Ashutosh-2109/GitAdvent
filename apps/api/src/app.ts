/**
 * GitAdvent API (Dev A). Route map mirrors the contract in
 * packages/shared/src/api.ts — keep them in sync.
 * Handlers marked notImplemented are still to build.
 */
import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { notImplemented, requireSession, type AuthEnv } from "./http";
import { exchange } from "./routes/auth";
import { claim, release, renew } from "./routes/claims";
import { createApiKey, createSeason, deleteChallenge, patchChallenge, schedule } from "./routes/manage";
import { me, repoChallenges, today } from "./routes/reads";
import { calendar, leaderboard } from "./routes/seasons";
import { githubWebhook } from "./routes/webhooks";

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

// ---------- maintainers (each handler checks org_roles → 403) ----------
member.get("/seasons/:id/schedule", schedule);
member.patch("/challenges/:id", patchChallenge);
member.delete("/challenges/:id", deleteChallenge);
member.post("/orgs/:org/seasons", createSeason);
// No SeasonPatch schema in packages/shared yet (contract change).
member.patch("/seasons/:id", notImplemented("update season"));
member.post("/orgs/:org/api-keys", createApiKey);

// ---------- GitHub webhooks ----------
app.post("/webhooks/github", githubWebhook);

// ---------- cron ----------
app.post("/cron/sweep", notImplemented("sweep"));

// Mounted last: member's requireSession runs on "*", so anything registered
// after this line (webhooks, cron) would be rejected as unauthenticated.
app.route("/", member);
