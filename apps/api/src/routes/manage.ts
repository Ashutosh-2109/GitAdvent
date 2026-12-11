/**
 * Maintainer routes (the Manage tab): GET /seasons/:id/schedule,
 * PATCH|DELETE /challenges/:id, POST /orgs/:org/seasons, POST /orgs/:org/api-keys.
 * Every handler checks org_roles first (403). Writes go through the same
 * core scheduling functions the MCP agent uses.
 */
import type { Context } from "hono";
import { createOrgApiKey, db, scheduling } from "@gitadvent/core";
import { ApiKeyCreated, ChallengePatch, ChallengeView, ScheduleResponse, SeasonCreate, type ErrorCode } from "@gitadvent/shared";
import type { z } from "zod";
import { CHALLENGE_SELECT, challengeViews, isUuid, likeExact, loadChallengeView, loadSeason, maybe, must } from "../data";
import { fail, type AuthEnv } from "../http";
import { ORG_SELECT, requireMaintainer, type OrgRow } from "../roles";

const SCHEDULING_CODES: Partial<Record<scheduling.SchedulingErrorCode, ErrorCode>> = {
  UNAUTHORIZED: "forbidden",
  FORBIDDEN: "forbidden",
  NOT_FOUND: "not_found",
  VALIDATION_ERROR: "validation",
  DUPLICATE_SCHEDULE: "validation",
  ISSUE_CLOSED: "validation",
  CONFLICT: "validation",
  RATE_LIMITED: "github_error",
  UPSTREAM_ERROR: "github_error",
};

/** Runs a scheduling call, turning its SchedulingErrors into ApiErrors (INTERNAL_ERROR stays a 500). */
async function scheduled<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const code = e instanceof scheduling.SchedulingError ? SCHEDULING_CODES[e.code] : undefined;
    if (code) fail(code, e instanceof Error ? e.message : "Scheduling failed");
    throw e;
  }
}

async function parseBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  const body = schema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) fail("validation", body.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return body.data;
}

async function orgByLogin(login: string): Promise<OrgRow> {
  const org = maybe(await db().from("orgs").select(ORG_SELECT).ilike("login", likeExact(login)).maybeSingle(), "load org");
  if (!org) fail("not_found", `GitAdvent isn't installed on ${login}`);
  return org;
}

async function orgById(orgId: string): Promise<OrgRow> {
  return must(await db().from("orgs").select(ORG_SELECT).eq("id", orgId).single(), "load org");
}

/** Loads the challenge's org and checks the caller maintains it. */
async function requireChallengeMaintainer(c: Context<AuthEnv>): Promise<string> {
  const id = c.req.param("id");
  if (!isUuid(id)) fail("not_found", "Challenge not found");
  const row = maybe(await db().from("challenges").select("seasons!inner(org_id)").eq("id", id).maybeSingle(), "load challenge");
  if (!row) fail("not_found", "Challenge not found");
  await requireMaintainer(c.get("session").memberId, await orgById(row.seasons.org_id));
  return id;
}

export async function schedule(c: Context<AuthEnv>) {
  const now = new Date();
  const season = await loadSeason(c.req.param("id"));
  if (!season) fail("not_found", "Season not found");
  const seasonRow = must(await db().from("seasons").select("org_id").eq("id", season.id).single(), "load season org");
  await requireMaintainer(c.get("session").memberId, await orgById(seasonRow.org_id));

  // Every challenge, hidden ones included: this is the maintainer's view.
  const rows = must(await db().from("challenges").select(CHALLENGE_SELECT).eq("season_id", season.id), "load challenges");
  return c.json(ScheduleResponse.parse({ season, challenges: await challengeViews(rows, now) }));
}

export async function patchChallenge(c: Context<AuthEnv>) {
  const id = await requireChallengeMaintainer(c);
  const patch = await parseBody(c, ChallengePatch);
  await scheduled(() => scheduling.updateChallenge(id, patch));
  return c.json(ChallengeView.parse(await loadChallengeView(id, new Date())));
}

/** Deletes a hidden challenge, or closes an unlocked one; refused with a live claim or stars. */
export async function deleteChallenge(c: Context<AuthEnv>) {
  const id = await requireChallengeMaintainer(c);
  await scheduled(() => scheduling.unscheduleChallenge(id));
  return c.body(null, 204);
}

/** Creates a draft season (same validation and overlap checks as the MCP create_season tool). */
export async function createSeason(c: Context<AuthEnv>) {
  const org = await orgByLogin(c.req.param("org")!);
  await requireMaintainer(c.get("session").memberId, org);
  const body = await parseBody(c, SeasonCreate);

  const created = await scheduled(() =>
    scheduling.createSeason(
      { id: org.id, login: org.login, githubOrgId: org.github_org_id, installationId: org.installation_id },
      {
        name: body.name,
        starts_on: body.startsOn,
        length_days: body.lengthDays,
        unlock_time: body.unlockTime,
        timezone: body.timezone,
        defaults: body.defaults,
        // Seasons made from the Manage tab go live at once: there is no PATCH /seasons/:id yet to activate a draft.
        status: "active",
      },
    ),
  );
  const season = await loadSeason(created.season_id);
  if (!season) throw new Error(`created season ${created.season_id} not found`);
  return c.json(season, 201);
}

/** A new MCP key for the org's agent. The plaintext key is in this response only. */
export async function createApiKey(c: Context<AuthEnv>) {
  const { memberId } = c.get("session");
  const org = await orgByLogin(c.req.param("org")!);
  await requireMaintainer(memberId, org);

  const key = await createOrgApiKey({ orgLogin: org.login, createdByMemberId: memberId });
  return c.json(ApiKeyCreated.parse({ id: key.id, prefix: key.prefix, key: key.key }), 201);
}
