/**
 * Invite codes and season membership, through the real Hono app against an
 * in-memory db. Unlike manage.test.ts, core's scheduling (createSeason,
 * rotateInviteCode) runs for real: its db module is swapped for the fake.
 */
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { InviteCodeResponse, JoinSeasonResponse, LeaderboardResponse, MeResponse, ScheduleResponse, isValidInviteCode } from "@gitadvent/shared";
import { FakeDb } from "./fake-db";

process.env.SESSION_JWT_SECRET = "test-session-secret";

type AnyFn = (...args: any[]) => any;

const gh = vi.hoisted(() => ({
  db: null as unknown,
  membership: null as unknown as Mock<AnyFn>,
  userRequest: null as unknown as Mock<AnyFn>,
}));

// core's own modules import "./db" directly, so mock it there too.
vi.mock("../../../packages/core/src/db", () => ({ db: () => gh.db }));
vi.mock("@gitadvent/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@gitadvent/core")>()),
  db: () => gh.db,
  installationOctokit: async () => ({ request: gh.membership }),
  userOctokit: async () => ({ request: gh.userRequest }),
}));

const { app } = await import("../src/app");
const { signSession } = await import("../src/http");

const ORG = "00000000-0000-4000-8000-00000000000a";
const REPO = "00000000-0000-4000-8000-00000000000b";
const SEASON = "00000000-0000-4000-8000-00000000000c";
const ENDED = "00000000-0000-4000-8000-00000000000d";
const DRAFT = "00000000-0000-4000-8000-00000000000e";
const OWNER = "00000000-0000-4000-8000-000000000001"; // maintainer (owns the personal-account "org")
const JOINER = "00000000-0000-4000-8000-000000000002";
const STRANGER = "00000000-0000-4000-8000-000000000003";
const OPEN = "00000000-0000-4000-8000-000000000010";

const DEFAULTS = { claimMinutes: { easy: 180, medium: 360, hard: 720 }, maxClaimDays: 3, renewEveryHours: 24 };
const season = (id: string, status: string, invite_code: string, starts_on = "2026-12-07") => ({
  id,
  org_id: ORG,
  name: `Season ${status}`,
  starts_on,
  length_days: 10,
  unlock_time: "18:00:00",
  timezone: "Asia/Kolkata",
  status,
  defaults: DEFAULTS,
  invite_code,
});

function seed() {
  return new FakeDb({
    orgs: [{ id: ORG, github_org_id: 219149185, login: "prayagxplorer", installation_id: 191264748 }],
    repos: [{ id: REPO, org_id: ORG, github_repo_id: 1279088875, full_name: "prayagxplorer/VIT.alumni", enabled: true }],
    seasons: [season(SEASON, "active", "XMASSTAR"), season(ENDED, "ended", "PASTWNTR", "2026-11-01"), season(DRAFT, "draft", "SPRNG234", "2027-01-10")],
    members: [
      { id: OWNER, github_user_id: 219149185, login: "prayagxplorer", avatar_url: "" },
      { id: JOINER, github_user_id: 90000002, login: "ashutosh", avatar_url: "" },
      { id: STRANGER, github_user_id: 90000003, login: "stranger", avatar_url: "" },
    ],
    org_roles: [{ org_id: ORG, member_id: OWNER, role: "maintainer", checked_at: new Date().toISOString() }],
    season_members: [{ season_id: SEASON, member_id: OWNER, joined_at: "2026-12-07T00:00:00Z" }],
    challenges: [
      {
        id: OPEN,
        season_id: SEASON,
        repo_id: REPO,
        issue_number: 1,
        title: "Issue 1",
        url: "https://github.com/prayagxplorer/VIT.alumni/issues/1",
        type: "daily",
        difficulty: "easy",
        day_number: 1,
        unlock_at: "2026-12-07T12:30:00.000Z",
        claim_duration_minutes: null,
        max_claim_days: null,
        auto_merge: false,
        status: "open",
      },
    ],
  });
}

let fake: FakeDb;

async function call(memberId: string, method: string, path: string, body?: unknown) {
  const token = await signSession({ memberId, login: "x" });
  const res = await app.request(path, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

const membersOf = (seasonId: string) =>
  fake
    .rows("season_members")
    .filter((m) => m.season_id === seasonId)
    .map((m) => m.member_id)
    .sort();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T10:00:00Z"));
  fake = seed();
  gh.db = fake;
  gh.membership = vi.fn(async () => {
    throw Object.assign(new Error("Not Found"), { status: 404 });
  });
  gh.userRequest = vi.fn(async () => ({ data: { id: 777 } }));
});

describe("POST /seasons/join", () => {
  it("joins with a valid code, typed any way", async () => {
    const res = await call(JOINER, "POST", "/seasons/join", { code: " xmas-star " });
    expect(res.status).toBe(200);
    const body = JoinSeasonResponse.parse(res.body);
    expect(body).toMatchObject({ alreadyMember: false, season: { id: SEASON, orgLogin: "prayagxplorer" } });
    expect(res.body.season.inviteCode).toBeUndefined(); // members never get the code back
    expect(membersOf(SEASON)).toEqual([OWNER, JOINER]);
  });

  it("is idempotent", async () => {
    await call(JOINER, "POST", "/seasons/join", { code: "XMASSTAR" });
    const again = await call(JOINER, "POST", "/seasons/join", { code: "XMAS STAR" });
    expect(again.status).toBe(200);
    expect(again.body.alreadyMember).toBe(true);
    expect(membersOf(SEASON)).toEqual([OWNER, JOINER]);
  });

  it("refuses unknown and malformed codes with invalid_code", async () => {
    for (const code of ["ZZZZ-ZZZZ", "XMAS-STA", "XMAS-ST0R"]) {
      const res = await call(JOINER, "POST", "/seasons/join", { code });
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("invalid_code");
    }
    expect((await call(JOINER, "POST", "/seasons/join", { code: "" })).body.code).toBe("validation");
    expect((await call(JOINER, "POST", "/seasons/join", {})).body.code).toBe("validation");
    expect(membersOf(SEASON)).toEqual([OWNER]);
  });

  it("refuses an ended season with season_ended", async () => {
    const res = await call(JOINER, "POST", "/seasons/join", { code: "PAST-WNTR" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("season_ended");
    expect(membersOf(ENDED)).toEqual([]);
  });

  it("lets members pre-register for a draft", async () => {
    const res = await call(JOINER, "POST", "/seasons/join", { code: "SPRN-G234" });
    expect(res.status).toBe(200);
    expect(res.body.season.status).toBe("draft");
    expect(membersOf(DRAFT)).toEqual([JOINER]);
  });
});

describe("/me after joining", () => {
  it("orgs = joined seasons + maintained orgs; joinedSeasons drives onboarding", async () => {
    const before = MeResponse.parse((await call(JOINER, "GET", "/me")).body);
    expect(before.joinedSeasons).toEqual([]);
    expect(before.orgs).toEqual([]);

    await call(JOINER, "POST", "/seasons/join", { code: "XMASSTAR" });
    const after = MeResponse.parse((await call(JOINER, "GET", "/me")).body);
    expect(after.joinedSeasons.map((s) => s.id)).toEqual([SEASON]);
    expect(after.orgs).toEqual(["prayagxplorer"]);
    expect(after.maintainerOf).toEqual([]);
  });

  it("leaves ended seasons out", async () => {
    fake.rows("season_members").push({ season_id: ENDED, member_id: JOINER });
    const me = MeResponse.parse((await call(JOINER, "GET", "/me")).body);
    expect(me.joinedSeasons).toEqual([]);
    expect(me.orgs).toEqual([]);
  });
});

describe("claiming needs membership", () => {
  it("a non-member gets not_a_member and nothing is posted", async () => {
    const res = await call(STRANGER, "POST", `/challenges/${OPEN}/claim`, {});
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("not_a_member");
    expect(fake.rows("claims")).toEqual([]);
    expect(gh.userRequest).not.toHaveBeenCalled();
  });

  it("the same member can claim once they've joined", async () => {
    await call(STRANGER, "POST", "/seasons/join", { code: "XMASSTAR" });
    const res = await call(STRANGER, "POST", `/challenges/${OPEN}/claim`, {});
    expect(res.status).toBe(200);
    expect(res.body.challenge.claim.member.id).toBe(STRANGER);
    expect(gh.userRequest).toHaveBeenCalledWith("POST /repos/{owner}/{repo}/issues/{issue_number}/comments", expect.anything());
  });
});

describe("leaderboard and highlights", () => {
  it("lists only members", async () => {
    fake.rows("season_members").push({ season_id: SEASON, member_id: JOINER });
    fake.tables.leaderboard = [
      { season_id: SEASON, track: "overall", member_id: OWNER, star_count: 1, last_star_at: "2026-12-08T10:00:00Z" },
      { season_id: SEASON, track: "overall", member_id: JOINER, star_count: 2, last_star_at: "2026-12-09T10:00:00Z" },
      { season_id: SEASON, track: "overall", member_id: STRANGER, star_count: 5, last_star_at: "2026-12-09T10:00:00Z" },
    ];
    const res = await call(OWNER, "GET", `/seasons/${SEASON}/leaderboard`);
    expect(res.status).toBe(200);
    const board = LeaderboardResponse.parse(res.body);
    expect(board.rows.map((r) => r.member.id)).toEqual([JOINER, OWNER]);
  });

  it("repo challenges (content script) only come from joined seasons", async () => {
    const repo = "/repos/prayagxplorer/VIT.alumni/challenges";
    expect((await call(STRANGER, "GET", repo)).body.challenges).toEqual([]);
    await call(STRANGER, "POST", "/seasons/join", { code: "XMASSTAR" });
    expect((await call(STRANGER, "GET", repo)).body.challenges.map((c: { id: string }) => c.id)).toEqual([OPEN]);
  });
});

describe("POST /seasons/:id/invite-code", () => {
  it("rotates for a maintainer: the old code dies, members stay", async () => {
    await call(JOINER, "POST", "/seasons/join", { code: "XMASSTAR" });
    const res = await call(OWNER, "POST", `/seasons/${SEASON}/invite-code`);
    expect(res.status).toBe(200);
    const { seasonId, inviteCode } = InviteCodeResponse.parse(res.body);
    expect(seasonId).toBe(SEASON);
    expect(inviteCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(inviteCode).not.toBe("XMAS-STAR");

    expect((await call(STRANGER, "POST", "/seasons/join", { code: "XMASSTAR" })).body.code).toBe("invalid_code");
    expect((await call(STRANGER, "POST", "/seasons/join", { code: inviteCode })).status).toBe(200);
    expect(membersOf(SEASON)).toEqual([OWNER, JOINER, STRANGER]);

    const schedule = ScheduleResponse.parse((await call(OWNER, "GET", `/seasons/${SEASON}/schedule`)).body);
    expect(schedule.season.inviteCode).toBe(inviteCode);
  });

  it("is 403 for a non-maintainer, even a member", async () => {
    await call(JOINER, "POST", "/seasons/join", { code: "XMASSTAR" });
    const res = await call(JOINER, "POST", `/seasons/${SEASON}/invite-code`);
    expect(res).toEqual({ status: 403, body: { code: "forbidden", message: "Only prayagxplorer maintainers can do this" } });
    expect(fake.rows("seasons").find((s) => s.id === SEASON)!.invite_code).toBe("XMASSTAR");
  });

  it("404s an unknown season", async () => {
    expect((await call(OWNER, "POST", "/seasons/00000000-0000-4000-8000-0000000000ff/invite-code")).status).toBe(404);
  });
});

describe("creating a season (core createSeason)", () => {
  it("generates a code and auto-joins the creator and the org's maintainers", async () => {
    const res = await call(OWNER, "POST", "/orgs/prayagxplorer/seasons", {
      name: "Spring",
      startsOn: "2027-02-01",
      lengthDays: 7,
      unlockTime: "18:00",
      timezone: "Asia/Kolkata",
      status: "draft", // the org already has an active season
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("draft");
    expect(res.body.inviteCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const row = fake.rows("seasons").find((s) => s.id === res.body.id)!;
    expect(isValidInviteCode(row.invite_code as string)).toBe(true);
    expect(membersOf(res.body.id)).toEqual([OWNER]);

    // The code works for everyone else right away.
    expect((await call(JOINER, "POST", "/seasons/join", { code: res.body.inviteCode })).body.alreadyMember).toBe(false);
  });

  it("joins every maintainer of the org, not just the creator", async () => {
    fake.rows("org_roles").push({ org_id: ORG, member_id: JOINER, role: "maintainer", checked_at: new Date().toISOString() });
    const res = await call(OWNER, "POST", "/orgs/prayagxplorer/seasons", {
      name: "Spring",
      startsOn: "2027-02-01",
      lengthDays: 7,
      unlockTime: "18:00",
      timezone: "Asia/Kolkata",
      status: "draft", // the org already has an active season
    });
    expect(membersOf(res.body.id)).toEqual([OWNER, JOINER]);
  });
});
