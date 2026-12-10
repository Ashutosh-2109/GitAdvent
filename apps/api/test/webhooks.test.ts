/**
 * Replays GitHub webhook payloads (test/fixtures) through the real Hono app
 * against an in-memory db. GitHub (App, installation GraphQL, member tokens)
 * is mocked at the @gitadvent/core boundary.
 */
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { buildPrLinkedComment, buildReleasedComment } from "@gitadvent/shared";
import { FakeDb } from "./fake-db";

const SECRET = "test-webhook-secret";

type AnyFn = (...args: any[]) => any;

const gh = vi.hoisted(() => ({
  db: null as unknown,
  /** issue numbers GraphQL closingIssuesReferences reports, per PR number */
  closing: {} as Record<number, number[]>,
  graphql: null as unknown as Mock<AnyFn>,
  userRequest: null as unknown as Mock<AnyFn>,
  onLinked: null as unknown as Mock<AnyFn>,
}));

vi.mock("@gitadvent/core", async (importOriginal) => {
  const { createHmac: hmac } = await import("node:crypto");
  return {
    ...(await importOriginal<typeof import("@gitadvent/core")>()),
    db: () => gh.db,
    githubApp: () => ({
      webhooks: {
        // Like @octokit/webhooks: throws on a missing or malformed signature, false on a mismatch.
        verify: async (body: string, sig: string) => {
          if (!sig?.startsWith("sha256=")) throw new TypeError("[@octokit/webhooks-methods] signature must be a string");
          return sig === `sha256=${hmac("sha256", SECRET).update(body).digest("hex")}`;
        },
      },
    }),
    installationOctokit: async () => ({ graphql: gh.graphql }),
    userOctokit: async () => ({ request: gh.userRequest }),
    mergePolicy: { onPullRequestLinked: (...a: unknown[]) => gh.onLinked(...a), onChecksCompleted: async () => {} },
  };
});

const { app } = await import("../src/app");

// ---------- fixtures ----------

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));

async function send(event: string, payload: unknown, opts: { delivery?: string; signature?: string | null } = {}) {
  const body = JSON.stringify(payload);
  const signature = opts.signature === undefined ? `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}` : opts.signature;
  const res = await app.request("/webhooks/github", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-github-event": event,
      "x-github-delivery": opts.delivery ?? randomUUID(),
      ...(signature === null ? {} : { "x-hub-signature-256": signature }),
    },
    body,
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

// ---------- db seed (ids match the fixtures: prayagxplorer/VIT.alumni, installation 191264748) ----------

const ORG = "00000000-0000-4000-8000-00000000000a";
const REPO = "00000000-0000-4000-8000-00000000000b";
const SEASON = "00000000-0000-4000-8000-00000000000c";
const CLAIMER = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const ISSUE3 = "00000000-0000-4000-8000-000000000003";
const ISSUE5 = "00000000-0000-4000-8000-000000000005";
const CLAIM = "00000000-0000-4000-8000-0000000000c1";

let fake: FakeDb;

function seed() {
  return new FakeDb({
    orgs: [{ id: ORG, github_org_id: 219149185, login: "prayagxplorer", installation_id: 191264748 }],
    repos: [{ id: REPO, org_id: ORG, github_repo_id: 1279088875, full_name: "prayagxplorer/VIT.alumni", enabled: true }],
    seasons: [{ id: SEASON, org_id: ORG, name: "Winter Season 2026", timezone: "Asia/Kolkata", status: "active" }],
    members: [
      { id: CLAIMER, github_user_id: 90000001, login: "advent-claimer", avatar_url: "" },
      { id: OTHER, github_user_id: 90000002, login: "someone-else", avatar_url: "" },
    ],
    challenges: [
      { id: ISSUE3, season_id: SEASON, repo_id: REPO, issue_number: 3, type: "daily", difficulty: "easy", status: "open", auto_merge: false },
      { id: ISSUE5, season_id: SEASON, repo_id: REPO, issue_number: 5, type: "daily", difficulty: "medium", status: "open", auto_merge: false },
    ],
    claims: [
      {
        id: CLAIM,
        challenge_id: ISSUE3,
        member_id: CLAIMER,
        status: "active",
        claimed_at: "2026-12-10T18:00:00Z",
        // Daily easy claim: 3h. The fixture PR opens at 19:00Z, inside the window.
        expires_at: "2026-12-10T21:00:00Z",
        comment_id: 777,
        custom_comment: null,
        pr_number: null,
      },
    ],
  });
}

const row = (table: string, id: string) => fake.rows(table).find((r) => r.id === id)!;
const stars = () => fake.rows("stars");

beforeEach(() => {
  fake = seed();
  gh.db = fake;
  gh.closing = { 21: [3], 22: [5] };
  gh.graphql = vi.fn(async (_q: string, vars: { number: number }) => ({
    repository: {
      pullRequest: {
        closingIssuesReferences: {
          nodes: (gh.closing[vars.number] ?? []).map((number) => ({ number, repository: { nameWithOwner: "prayagxplorer/VIT.alumni" } })),
        },
      },
    },
  }));
  gh.userRequest = vi.fn(async () => ({ data: {} }));
  gh.onLinked = vi.fn(async () => {});
});

/** Puts the seed in the state right after star 1 on PR #21. */
async function linkPr21() {
  expect((await send("pull_request", fixture("pull_request.opened"))).status).toBe(200);
}

// ---------- tests ----------

describe("POST /webhooks/github", () => {
  it("rejects a bad signature without recording the delivery", async () => {
    const res = await send("pull_request", fixture("pull_request.opened"), { signature: "sha256=deadbeef" });
    expect(res.status).toBe(401);
    expect(fake.rows("webhook_deliveries")).toHaveLength(0);
    expect(stars()).toHaveLength(0);
  });

  it("rejects a missing or malformed signature with 401, not 500", async () => {
    expect((await send("ping", {}, { signature: null })).status).toBe(401);
    expect((await send("ping", {}, { signature: "garbage" })).status).toBe(401);
    expect(fake.rows("webhook_deliveries")).toHaveLength(0);
  });

  it("awards star 1 when the claimer opens a PR that closes the claimed issue", async () => {
    const res = await send("pull_request", fixture("pull_request.opened"), { delivery: "d-opened" });
    expect(res).toEqual({ status: 200, body: { ok: true, result: "#3 pr star" } });

    expect(stars()).toEqual([
      expect.objectContaining({
        member_id: CLAIMER,
        season_id: SEASON,
        challenge_id: ISSUE3,
        kind: "pr",
        track: "easy",
        earned_at: "2026-12-10T19:00:00.000Z",
        // 19:00 UTC is 00:30 IST the next day.
        earned_on: "2026-12-11",
      }),
    ]);
    expect(row("claims", CLAIM)).toMatchObject({ status: "pr_linked", pr_number: 21 });
    expect(row("challenges", ISSUE3)).toMatchObject({ status: "pr_open" });
    expect(fake.rows("pull_requests")).toEqual([
      expect.objectContaining({ repo_id: REPO, number: 21, author_member_id: CLAIMER, challenge_id: ISSUE3, claim_id: CLAIM, state: "open" }),
    ]);
    expect(fake.rows("webhook_deliveries")).toEqual([expect.objectContaining({ delivery_id: "d-opened", event: "pull_request" })]);

    // Claim comment edited as the member, through the shared comment rules.
    expect(gh.userRequest).toHaveBeenCalledWith("PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}", {
      owner: "prayagxplorer",
      repo: "VIT.alumni",
      comment_id: 777,
      body: buildPrLinkedComment({ type: "daily", prNumber: 21, custom: null }),
    });
    expect(gh.onLinked).toHaveBeenCalledOnce();
    expect(gh.onLinked).toHaveBeenCalledWith(
      { id: ISSUE3, autoMerge: false, installationId: 191264748 },
      { repo: "prayagxplorer/VIT.alumni", number: 21, authorLogin: "advent-claimer", headSha: "8f2c1d4e5b6a7980123456789abcdef012345678" },
    );
  });

  it("returns 200 and does nothing for a duplicate delivery", async () => {
    const payload = fixture("pull_request.opened");
    await send("pull_request", payload, { delivery: "d-dup" });
    const snapshot = structuredClone(fake.tables);
    gh.graphql.mockClear();
    gh.userRequest.mockClear();
    gh.onLinked.mockClear();

    const res = await send("pull_request", payload, { delivery: "d-dup" });
    expect(res).toEqual({ status: 200, body: { ok: true, duplicate: true } });
    expect(fake.tables).toEqual(snapshot);
    expect(gh.graphql).not.toHaveBeenCalled();
    expect(gh.userRequest).not.toHaveBeenCalled();
    expect(gh.onLinked).not.toHaveBeenCalled();
  });

  it("does nothing for a PR that links an unclaimed issue", async () => {
    const res = await send("pull_request", fixture("pull_request.opened.unclaimed"));
    expect(res).toEqual({ status: 200, body: { ok: true, result: "#5 unclaimed" } });
    expect(stars()).toHaveLength(0);
    expect(fake.rows("pull_requests")).toHaveLength(0);
    expect(row("challenges", ISSUE5)).toMatchObject({ status: "open" });
    expect(gh.userRequest).not.toHaveBeenCalled();
    expect(gh.onLinked).not.toHaveBeenCalled();
  });

  it("does not award a PR from someone other than the claimer", async () => {
    const payload = fixture("pull_request.opened");
    payload.pull_request.user = { login: "someone-else", id: 90000002 };
    const res = await send("pull_request", payload);
    expect(res.body.result).toBe("#3 not_claimer");
    expect(stars()).toHaveLength(0);
    expect(row("claims", CLAIM)).toMatchObject({ status: "active", pr_number: null });
  });

  it("does not award a PR opened after the claim expired", async () => {
    row("claims", CLAIM).expires_at = "2026-12-10T18:30:00Z";
    const res = await send("pull_request", fixture("pull_request.opened"));
    expect(res.body.result).toBe("#3 claim_not_live");
    expect(stars()).toHaveLength(0);
  });

  it("falls back to parsing 'Closes #N' when GraphQL fails", async () => {
    gh.graphql.mockRejectedValueOnce(Object.assign(new Error("Bad credentials"), { status: 401 }));
    const res = await send("pull_request", fixture("pull_request.opened"));
    expect(res.body.result).toBe("#3 pr star");
    expect(stars()).toHaveLength(1);
  });

  it("ignores PRs from non-members and untracked repos without calling GitHub", async () => {
    const stranger = fixture("pull_request.opened");
    stranger.pull_request.user = { login: "drive-by", id: 123 };
    expect((await send("pull_request", stranger)).body.result).toBe("author isn't a GitAdvent member");

    const elsewhere = fixture("pull_request.opened");
    elsewhere.repository = { id: 42, full_name: "someone/else" };
    expect((await send("pull_request", elsewhere)).body.result).toBe("repo not tracked");
    expect(gh.graphql).not.toHaveBeenCalled();
  });

  it("re-evaluating on edit keeps a single star and doesn't re-run the link side effects", async () => {
    await linkPr21();
    gh.userRequest.mockClear();
    gh.onLinked.mockClear();

    const res = await send("pull_request", fixture("pull_request.edited"));
    expect(res.body.result).toBe("#3 pr star already awarded");
    expect(stars()).toHaveLength(1);
    expect(gh.userRequest).not.toHaveBeenCalled();
    expect(gh.onLinked).not.toHaveBeenCalled();
  });

  it("awards star 2 on merge: challenge merged, claim done", async () => {
    await linkPr21();
    const res = await send("pull_request", fixture("pull_request.closed.merged"));
    expect(res.body.result).toBe("#3 merge star");

    expect(stars().map((s) => [s.kind, s.track, s.earned_on])).toEqual([
      ["pr", "easy", "2026-12-11"],
      ["merge", "easy", "2026-12-11"],
    ]);
    expect(row("challenges", ISSUE3)).toMatchObject({ status: "merged" });
    expect(row("claims", CLAIM)).toMatchObject({ status: "done" });
    expect(fake.rows("pull_requests")[0]).toMatchObject({ state: "merged", merged_at: "2026-12-11T05:00:00Z" });
  });

  it("finds the merged PR's claim through pr_number even if GraphQL and the body show no link", async () => {
    await linkPr21();
    gh.closing = {};
    const merged = fixture("pull_request.closed.merged");
    merged.pull_request.body = "Dark mode toggle.";
    expect((await send("pull_request", merged)).body.result).toBe("#3 merge star");
  });

  it("gives no merge star when the PR was never linked", async () => {
    const res = await send("pull_request", fixture("pull_request.closed.merged"));
    expect(res.body.result).toBe("#3 not_linked");
    expect(stars()).toHaveLength(0);
    expect(row("challenges", ISSUE3)).toMatchObject({ status: "open" });
  });

  it("a PR closed without merging releases the claim, reopens the challenge and keeps the PR star", async () => {
    await linkPr21();
    gh.userRequest.mockClear();
    const res = await send("pull_request", fixture("pull_request.closed.unmerged"));
    expect(res.body.result).toBe("#3 released");

    expect(row("claims", CLAIM)).toMatchObject({ status: "released" });
    expect(row("challenges", ISSUE3)).toMatchObject({ status: "open" });
    expect(stars()).toEqual([expect.objectContaining({ kind: "pr" })]);
    expect(fake.rows("pull_requests")[0]).toMatchObject({ state: "closed" });
    expect(gh.userRequest).toHaveBeenCalledWith(
      "PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}",
      expect.objectContaining({ comment_id: 777, body: buildReleasedComment() }),
    );
  });

  it("closing a PR that holds no claim changes nothing", async () => {
    const res = await send("pull_request", fixture("pull_request.closed.unmerged"));
    expect(res.body.result).toBe("no claims held by this PR");
    expect(row("claims", CLAIM)).toMatchObject({ status: "active" });
  });

  it("issues.closed closes the challenge but never overwrites merged", async () => {
    expect((await send("issues", fixture("issues.closed"))).body.result).toBe("1 challenge(s) closed");
    expect(row("challenges", ISSUE3)).toMatchObject({ status: "closed" });

    row("challenges", ISSUE3).status = "merged";
    expect((await send("issues", fixture("issues.closed"))).body.result).toBe("0 challenge(s) closed");
    expect(row("challenges", ISSUE3)).toMatchObject({ status: "merged" });
  });

  it("merge still lands when issues.closed arrived first", async () => {
    await linkPr21();
    await send("issues", fixture("issues.closed"));
    expect(row("challenges", ISSUE3)).toMatchObject({ status: "closed" });
    expect((await send("pull_request", fixture("pull_request.closed.merged"))).body.result).toBe("#3 merge star");
    expect(row("challenges", ISSUE3)).toMatchObject({ status: "merged" });
  });

  it("installation.created (recorded delivery) upserts the org and its repos", async () => {
    fake = new FakeDb();
    gh.db = fake;
    const res = await send("installation", fixture("installation.created"), { delivery: "1d0515ea-f496-11f1-8599-1ae879848bde" });
    expect(res.status).toBe(200);
    expect(fake.rows("orgs")).toEqual([expect.objectContaining({ github_org_id: 219149185, login: "prayagxplorer", installation_id: 191264748 })]);
    expect(fake.rows("repos")).toEqual([
      expect.objectContaining({ org_id: fake.rows("orgs")[0]!.id, github_repo_id: 1279088875, full_name: "prayagxplorer/VIT.alumni", enabled: true }),
    ]);
  });

  it("installation_repositories adds new repos and disables removed ones, keeping existing rows", async () => {
    const res = await send("installation_repositories", fixture("installation_repositories.added"));
    expect(res.body.result).toBe("org prayagxplorer: 1 repo(s) upserted, 1 disabled");
    expect(fake.rows("orgs")).toHaveLength(1);
    expect(row("repos", REPO)).toMatchObject({ enabled: false });
    expect(fake.rows("repos").find((r) => r.github_repo_id === 1279099001)).toMatchObject({ org_id: ORG, enabled: true });

    // Disabled repos are no longer tracked.
    expect((await send("pull_request", fixture("pull_request.opened"))).body.result).toBe("repo not tracked");
  });

  it("forgets the delivery when processing fails, so a redelivery retries it", async () => {
    fake.failOn = { table: "stars", op: "insert" };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const first = await send("pull_request", fixture("pull_request.opened"), { delivery: "d-retry" });
    expect(first.status).toBe(500);
    expect(fake.rows("webhook_deliveries")).toHaveLength(0);
    quiet.mockRestore();

    const retry = await send("pull_request", fixture("pull_request.opened"), { delivery: "d-retry" });
    expect(retry.body.result).toBe("#3 pr star");
    expect(stars()).toHaveLength(1);
  });

  it("acknowledges events it doesn't handle", async () => {
    expect((await send("ping", { zen: "Keep it logically awesome." })).body).toEqual({ ok: true, result: "ignored event" });
    expect((await send("issues", { ...fixture("issues.closed"), action: "labeled" })).body).toEqual({ ok: true, result: "ignored action" });
  });
});
