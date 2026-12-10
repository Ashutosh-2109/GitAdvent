/**
 * POST /cron/sweep through the real Hono app against an in-memory db. Member
 * tokens (comment edits) are mocked at the @gitadvent/core boundary.
 */
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { buildExpiredComment } from "@gitadvent/shared";
import { FakeDb } from "./fake-db";

process.env.CRON_SECRET = "test-cron-secret";

type AnyFn = (...args: any[]) => any;

const gh = vi.hoisted(() => ({
  db: null as unknown,
  userRequest: null as unknown as Mock<AnyFn>,
}));

vi.mock("@gitadvent/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@gitadvent/core")>()),
  db: () => gh.db,
  userOctokit: async () => ({ request: gh.userRequest }),
}));

const { app } = await import("../src/app");

const REPO = "00000000-0000-4000-8000-00000000000b";
const CHALLENGE = "00000000-0000-4000-8000-000000000003";
const MEMBER = "00000000-0000-4000-8000-000000000001";
const STALE = "00000000-0000-4000-8000-0000000000c1";
const LIVE = "00000000-0000-4000-8000-0000000000c2";
const LINKED = "00000000-0000-4000-8000-0000000000c3";

const hoursFromNow = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const claim = (id: string, status: string, expiresAt: string, commentId: number) => ({
  id,
  challenge_id: CHALLENGE,
  member_id: MEMBER,
  status,
  expires_at: expiresAt,
  comment_id: commentId,
});

let fake: FakeDb;

beforeEach(() => {
  fake = new FakeDb({
    repos: [{ id: REPO, full_name: "prayagxplorer/VIT.alumni" }],
    challenges: [{ id: CHALLENGE, repo_id: REPO, issue_number: 3, status: "open" }],
    claims: [
      claim(STALE, "active", hoursFromNow(-1), 101),
      claim(LIVE, "active", hoursFromNow(2), 102),
      claim(LINKED, "pr_linked", hoursFromNow(-1), 103),
    ],
  });
  gh.db = fake;
  gh.userRequest = vi.fn(async () => ({ data: {} }));
});

const sweep = (authorization?: string) =>
  app.request("/cron/sweep", { method: "POST", headers: authorization ? { authorization } : {} });

const status = (id: string) => fake.rows("claims").find((r) => r.id === id)?.status;

describe("POST /cron/sweep", () => {
  it("rejects a missing or wrong secret", async () => {
    expect((await sweep()).status).toBe(401);
    expect((await sweep("Bearer wrong")).status).toBe(401);
    expect(status(STALE)).toBe("active");
    expect(gh.userRequest).not.toHaveBeenCalled();
  });

  it("expires dead active claims and edits only their comments", async () => {
    const res = await sweep("Bearer test-cron-secret");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ expired: 1 });

    expect(status(STALE)).toBe("expired");
    expect(status(LIVE)).toBe("active");
    expect(status(LINKED)).toBe("pr_linked");

    expect(gh.userRequest).toHaveBeenCalledTimes(1);
    expect(gh.userRequest).toHaveBeenCalledWith("PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}", {
      owner: "prayagxplorer",
      repo: "VIT.alumni",
      comment_id: 101,
      body: buildExpiredComment(),
    });
  });

  it("is a no-op on a second run", async () => {
    await sweep("Bearer test-cron-secret");
    const res = await sweep("Bearer test-cron-secret");
    expect(await res.json()).toEqual({ expired: 0 });
    expect(gh.userRequest).toHaveBeenCalledTimes(1);
  });

  it("still expires the claim when GitHub refuses the edit", async () => {
    gh.userRequest.mockRejectedValueOnce(Object.assign(new Error("Not Found"), { status: 404 }));
    const res = await sweep("Bearer test-cron-secret");
    expect(res.status).toBe(200);
    expect(status(STALE)).toBe("expired");
  });
});
