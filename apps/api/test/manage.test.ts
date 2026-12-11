/**
 * Maintainer routes and the org_roles refresh, through the real Hono app
 * against an in-memory db. GitHub membership checks and the core scheduling /
 * api-key services are mocked at the @gitadvent/core boundary.
 */
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ScheduleResponse } from "@gitadvent/shared";
import { FakeDb } from "./fake-db";

process.env.SESSION_JWT_SECRET = "test-session-secret";

type AnyFn = (...args: any[]) => any;

const gh = vi.hoisted(() => ({
  db: null as unknown,
  membership: null as unknown as Mock<AnyFn>,
  updateChallenge: null as unknown as Mock<AnyFn>,
  unscheduleChallenge: null as unknown as Mock<AnyFn>,
  createSeason: null as unknown as Mock<AnyFn>,
  updateSeason: null as unknown as Mock<AnyFn>,
  createOrgApiKey: null as unknown as Mock<AnyFn>,
}));

vi.mock("@gitadvent/core", async (importOriginal) => {
  const core = await importOriginal<typeof import("@gitadvent/core")>();
  return {
    ...core,
    db: () => gh.db,
    installationOctokit: async () => ({ request: gh.membership }),
    createOrgApiKey: (...a: unknown[]) => gh.createOrgApiKey(...a),
    scheduling: {
      ...core.scheduling,
      updateChallenge: (...a: unknown[]) => gh.updateChallenge(...a),
      unscheduleChallenge: (...a: unknown[]) => gh.unscheduleChallenge(...a),
      createSeason: (...a: unknown[]) => gh.createSeason(...a),
      updateSeason: (...a: unknown[]) => gh.updateSeason(...a),
    },
  };
});

const { app } = await import("../src/app");
const { signSession } = await import("../src/http");
const { scheduling } = await import("@gitadvent/core");

// prayagxplorer is a personal account: its github_org_id is the owner's user id.
const ORG = "00000000-0000-4000-8000-00000000000a";
const REPO = "00000000-0000-4000-8000-00000000000b";
const SEASON = "00000000-0000-4000-8000-00000000000c";
const OWNER = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const OPEN = "00000000-0000-4000-8000-000000000003";
const HIDDEN = "00000000-0000-4000-8000-000000000004";
const DRAFT = "00000000-0000-4000-8000-00000000000d";

const challenge = (id: string, issue: number, day: number, unlockAt: string) => ({
  id,
  season_id: SEASON,
  repo_id: REPO,
  issue_number: issue,
  title: `Issue ${issue}`,
  url: `https://github.com/prayagxplorer/VIT.alumni/issues/${issue}`,
  type: "daily",
  difficulty: "easy",
  day_number: day,
  unlock_at: unlockAt,
  claim_duration_minutes: null,
  max_claim_days: null,
  auto_merge: false,
  status: "open",
});

function seed() {
  return new FakeDb({
    orgs: [{ id: ORG, github_org_id: 219149185, login: "prayagxplorer", installation_id: 191264748 }],
    repos: [{ id: REPO, org_id: ORG, github_repo_id: 1279088875, full_name: "prayagxplorer/VIT.alumni", enabled: true }],
    seasons: [
      {
        id: SEASON,
        org_id: ORG,
        name: "Winter Season 2026",
        starts_on: "2026-12-07",
        length_days: 10,
        unlock_time: "18:00:00",
        timezone: "Asia/Kolkata",
        status: "active",
        defaults: { claimMinutes: { easy: 180, medium: 360, hard: 720 }, maxClaimDays: 3, renewEveryHours: 24 },
        invite_code: "XMASSTAR",
      },
    ],
    season_members: [{ season_id: SEASON, member_id: OWNER, joined_at: "2026-12-07T00:00:00Z" }],
    members: [
      { id: OWNER, github_user_id: 219149185, login: "prayagxplorer", avatar_url: "" },
      { id: OTHER, github_user_id: 90000002, login: "someone-else", avatar_url: "" },
    ],
    challenges: [challenge(OPEN, 1, 1, "2026-12-07T12:30:00.000Z"), challenge(HIDDEN, 9, 10, "2099-01-01T12:30:00.000Z")],
  });
}

let fake: FakeDb;

async function call(memberId: string | null, method: string, path: string, body?: unknown) {
  const token = memberId ? await signSession({ memberId, login: "x" }) : null;
  const res = await app.request(path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: res.status === 204 ? null : ((await res.json()) as any) };
}

const roleOf = (memberId: string) => fake.rows("org_roles").find((r) => r.member_id === memberId)?.role;

beforeEach(() => {
  fake = seed();
  gh.db = fake;
  // Personal account: GitHub has no org membership for anyone.
  gh.membership = vi.fn(async () => {
    throw Object.assign(new Error("Not Found"), { status: 404 });
  });
  gh.updateChallenge = vi.fn(async () => {});
  gh.unscheduleChallenge = vi.fn(async () => {});
  gh.createSeason = vi.fn(async () => ({ season_id: SEASON }));
  gh.updateSeason = vi.fn(async () => {});
  gh.createOrgApiKey = vi.fn(async () => ({ id: "key-1", prefix: "ga_live_abcdef12", key: "ga_live_secret", orgId: ORG, orgLogin: "prayagxplorer" }));
});

describe("maintainer routes", () => {
  const routes: [string, string, unknown?][] = [
    ["GET", `/seasons/${SEASON}/schedule`],
    ["PATCH", `/challenges/${OPEN}`, { dayNumber: 2 }],
    ["DELETE", `/challenges/${OPEN}`],
    ["POST", "/orgs/prayagxplorer/seasons", { name: "S", startsOn: "2027-01-01", lengthDays: 7, unlockTime: "18:00", timezone: "Asia/Kolkata" }],
    ["POST", "/orgs/prayagxplorer/api-keys"],
    ["GET", "/orgs/prayagxplorer/seasons"],
    ["PATCH", `/seasons/${SEASON}`, { status: "ended" }],
    ["POST", `/seasons/${SEASON}/invite-code`],
  ];

  it.each(routes)("%s %s needs a session (401)", async (method, path, body) => {
    expect((await call(null, method, path, body)).status).toBe(401);
  });

  it.each(routes)("%s %s is 403 for a non-maintainer", async (method, path, body) => {
    const res = await call(OTHER, method, path, body);
    expect(res).toEqual({ status: 403, body: { code: "forbidden", message: "Only prayagxplorer maintainers can do this" } });
    expect(gh.updateChallenge).not.toHaveBeenCalled();
    expect(gh.unscheduleChallenge).not.toHaveBeenCalled();
    expect(gh.createSeason).not.toHaveBeenCalled();
    expect(gh.updateSeason).not.toHaveBeenCalled();
    expect(gh.createOrgApiKey).not.toHaveBeenCalled();
  });

  it("GET schedule returns hidden challenges too", async () => {
    const res = await call(OWNER, "GET", `/seasons/${SEASON}/schedule`);
    expect(res.status).toBe(200);
    const parsed = ScheduleResponse.parse(res.body);
    expect(parsed.challenges.map((c) => c.id).sort()).toEqual([OPEN, HIDDEN]);
    expect(parsed.season.id).toBe(SEASON);
    expect(parsed.season.inviteCode).toBe("XMAS-STAR");
  });

  it("404s unknown seasons and challenges", async () => {
    expect((await call(OWNER, "GET", "/seasons/not-a-uuid/schedule")).status).toBe(404);
    expect((await call(OWNER, "PATCH", "/challenges/00000000-0000-4000-8000-0000000000ff", {})).status).toBe(404);
    expect((await call(OWNER, "POST", "/orgs/nobody/api-keys")).status).toBe(404);
  });

  it("PATCH validates against ChallengePatch, then calls scheduling.updateChallenge", async () => {
    expect((await call(OWNER, "PATCH", `/challenges/${OPEN}`, { dayNumber: 0 })).status).toBe(400);
    const res = await call(OWNER, "PATCH", `/challenges/${OPEN}`, { dayNumber: 2 });
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(OPEN);
    expect(gh.updateChallenge).toHaveBeenCalledWith(OPEN, { dayNumber: 2 });
  });

  it("maps SchedulingErrors to ApiErrors", async () => {
    gh.unscheduleChallenge.mockRejectedValueOnce(new scheduling.SchedulingError("CONFLICT", "has a live claim"));
    expect(await call(OWNER, "DELETE", `/challenges/${OPEN}`)).toEqual({ status: 400, body: { code: "validation", message: "has a live claim" } });
    expect(await call(OWNER, "DELETE", `/challenges/${OPEN}`)).toEqual({ status: 204, body: null });
  });

  it("POST seasons creates through scheduling.createSeason (active by default, creator joins) and returns the season with its code", async () => {
    const res = await call(OWNER, "POST", "/orgs/PrayagXplorer/seasons", {
      name: "Spring",
      startsOn: "2027-01-01",
      lengthDays: 7,
      unlockTime: "18:00",
      timezone: "Asia/Kolkata",
    });
    expect(res.status).toBe(201);
    expect(res.body.id).toBe(SEASON);
    expect(res.body.inviteCode).toBe("XMAS-STAR");
    expect(gh.createSeason).toHaveBeenCalledWith(
      { id: ORG, login: "prayagxplorer", githubOrgId: 219149185, installationId: 191264748 },
      expect.objectContaining({ name: "Spring", starts_on: "2027-01-01", length_days: 7, unlock_time: "18:00", status: "active" }),
      { createdByMemberId: OWNER },
    );
    await call(OWNER, "POST", "/orgs/prayagxplorer/seasons", { name: "Now", startsOn: "2027-01-01", lengthDays: 7, unlockTime: "18:00", timezone: "Asia/Kolkata", status: "active" });
    expect(gh.createSeason).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ status: "active" }), { createdByMemberId: OWNER });
    expect((await call(OWNER, "POST", "/orgs/prayagxplorer/seasons", { name: "x", lengthDays: 3 })).status).toBe(400);
  });

  it("POST api-keys returns the key once, created by the caller", async () => {
    const res = await call(OWNER, "POST", "/orgs/prayagxplorer/api-keys");
    expect(res).toEqual({ status: 201, body: { id: "key-1", prefix: "ga_live_abcdef12", key: "ga_live_secret" } });
    expect(gh.createOrgApiKey).toHaveBeenCalledWith({ orgLogin: "prayagxplorer", createdByMemberId: OWNER });
  });

  it("GET seasons lists the org's seasons, drafts included", async () => {
    fake.rows("seasons").push({ ...fake.rows("seasons")[0]!, id: DRAFT, name: "Spring", starts_on: "2027-01-01", status: "draft", invite_code: "SPRNG234" });
    const res = await call(OWNER, "GET", "/orgs/prayagxplorer/seasons");
    expect(res.status).toBe(200);
    expect(res.body.seasons.map((x: { id: string; status: string; inviteCode: string }) => [x.id, x.status, x.inviteCode])).toEqual([
      [SEASON, "active", "XMAS-STAR"],
      [DRAFT, "draft", "SPRN-G234"],
    ]);
  });

  it("PATCH /seasons/:id validates against SeasonPatch, then calls scheduling.updateSeason", async () => {
    expect((await call(OWNER, "PATCH", `/seasons/${SEASON}`, {})).status).toBe(400);
    expect((await call(OWNER, "PATCH", `/seasons/${SEASON}`, { status: "paused" })).status).toBe(400);
    expect((await call(OWNER, "PATCH", "/seasons/not-a-uuid", { status: "ended" })).status).toBe(404);

    const res = await call(OWNER, "PATCH", `/seasons/${SEASON}`, { name: "Renamed" });
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(SEASON);
    expect(gh.updateSeason).toHaveBeenCalledWith(ORG, SEASON, { name: "Renamed" });

    gh.updateSeason.mockRejectedValueOnce(new scheduling.SchedulingError("CONFLICT", '"Winter" is already active'));
    expect(await call(OWNER, "PATCH", `/seasons/${SEASON}`, { status: "active" })).toEqual({
      status: 400,
      body: { code: "validation", message: '"Winter" is already active' },
    });
  });
});

describe("org_roles refresh", () => {
  it("/me makes the personal-account owner a maintainer and everyone else a member", async () => {
    const owner = await call(OWNER, "GET", "/me");
    expect(owner.status).toBe(200);
    expect(owner.body.maintainerOf).toEqual(["prayagxplorer"]);
    expect(roleOf(OWNER)).toBe("maintainer");
    expect(gh.membership).not.toHaveBeenCalled();

    expect(owner.body.joinedSeasons.map((x: { id: string }) => x.id)).toEqual([SEASON]);

    // Not joined and not a maintainer: no orgs at all (the extension shows onboarding).
    const other = await call(OTHER, "GET", "/me");
    expect(other.body.maintainerOf).toEqual([]);
    expect(other.body.orgs).toEqual([]);
    expect(other.body.joinedSeasons).toEqual([]);
    expect(roleOf(OTHER)).toBe("member");
  });

  it("uses the org membership role for real orgs", async () => {
    fake.rows("orgs")[0]!.github_org_id = 5550001; // now an org, not OWNER's account
    gh.membership = vi.fn(async (_route: string, p: { username: string }) => ({
      data: { state: "active", role: p.username === "someone-else" ? "admin" : "member" },
    }));
    expect((await call(OTHER, "GET", "/me")).body.maintainerOf).toEqual(["prayagxplorer"]);
    expect((await call(OWNER, "GET", "/me")).body.maintainerOf).toEqual([]);
    expect(gh.membership).toHaveBeenCalledWith("GET /orgs/{org}/memberships/{username}", { org: "prayagxplorer", username: "someone-else" });
  });

  it("trusts a row checked within the hour and re-checks a stale one", async () => {
    fake.rows("org_roles").push({ org_id: ORG, member_id: OTHER, role: "maintainer", checked_at: new Date().toISOString() });
    expect((await call(OTHER, "GET", "/me")).body.maintainerOf).toEqual(["prayagxplorer"]);
    expect(gh.membership).not.toHaveBeenCalled();

    fake.rows("org_roles")[0]!.checked_at = new Date(Date.now() - 61 * 60_000).toISOString();
    expect((await call(OTHER, "GET", "/me")).body.maintainerOf).toEqual([]);
    expect(roleOf(OTHER)).toBe("member");
  });

  it("keeps the cached role when GitHub can't answer", async () => {
    fake.rows("orgs")[0]!.github_org_id = 5550001;
    fake.rows("org_roles").push({ org_id: ORG, member_id: OTHER, role: "maintainer", checked_at: "2026-01-01T00:00:00Z" });
    gh.membership = vi.fn(async () => {
      throw Object.assign(new Error("Resource not accessible by integration"), { status: 403 });
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await call(OTHER, "GET", "/me")).body.maintainerOf).toEqual(["prayagxplorer"]);
    expect(fake.rows("org_roles")[0]!.checked_at).toBe("2026-01-01T00:00:00Z");
  });

  it("a maintainer route re-checks a stale role before allowing it", async () => {
    fake.rows("org_roles").push({ org_id: ORG, member_id: OTHER, role: "maintainer", checked_at: "2026-01-01T00:00:00Z" });
    expect((await call(OTHER, "POST", "/orgs/prayagxplorer/api-keys")).status).toBe(403);
  });
});
