import { describe, expect, it } from "vitest";
import { DEFAULT_SEASON_DEFAULTS, COMMENT_MARKER, starColorKey } from "../constants";
import { ChallengePatch, JoinSeasonRequest, ScheduleItem, SeasonCreate, SeasonPatch } from "../api";
import { makeFixtures } from "../fixtures";
import { canRenew, claimBlockReason, claimWindow, isClaimLive, renewedExpiry } from "./claims";
import { parseClosingRefs } from "./closing-refs";
import { buildClaimComment } from "./comment";
import { highlightState } from "./highlight";
import { rankRows } from "./leaderboard";
import { INVITE_CODE_ALPHABET, formatInviteCode, generateInviteCode, isValidInviteCode, normalizeInviteCode } from "./invite-code";
import { canChangeSeasonStatus } from "./season";
import { evaluatePrLinked, evaluatePrMerged } from "./stars";
import { computeStreak } from "./streak";
import { HOUR, localDate, zonedTimeToUtc } from "./time";
import { seasonDayAt, unlockAtForDay } from "./unlock";

const D = DEFAULT_SEASON_DEFAULTS;
const t = (s: string) => new Date(s);

describe("time", () => {
  it("converts IST wall clock to UTC", () => {
    expect(zonedTimeToUtc("2026-12-10", "18:00", "Asia/Kolkata").toISOString()).toBe("2026-12-10T12:30:00.000Z");
    expect(zonedTimeToUtc("2026-12-10", "00:00", "Asia/Kolkata").toISOString()).toBe("2026-12-09T18:30:00.000Z");
  });
  it("gives the IST date across UTC midnight", () => {
    expect(localDate(t("2026-12-09T19:00:00Z"), "Asia/Kolkata")).toBe("2026-12-10");
  });
});

describe("unlock", () => {
  const season = { startsOn: "2026-12-10", lengthDays: 7, unlockTime: "18:00", timezone: "Asia/Kolkata" };
  it("computes unlock time per day", () => {
    expect(unlockAtForDay(season, 3).toISOString()).toBe("2026-12-12T12:30:00.000Z");
  });
  it("finds the current season day", () => {
    expect(seasonDayAt(season, t("2026-12-10T12:00:00Z"))).toBeNull(); // before day 1 unlock
    expect(seasonDayAt(season, t("2026-12-10T12:30:00Z"))).toBe(1);
    expect(seasonDayAt(season, t("2026-12-11T10:00:00Z"))).toBe(1); // day 2 not unlocked yet
    expect(seasonDayAt(season, t("2026-12-11T13:00:00Z"))).toBe(2);
    expect(seasonDayAt(season, t("2026-12-18T13:00:00Z"))).toBeNull(); // past day 7
  });
});

describe("claims", () => {
  const now = t("2026-12-10T10:00:00Z");
  it("uses agent duration, else default by difficulty", () => {
    const base = { type: "daily" as const, difficulty: "medium" as const, maxClaimDays: null };
    expect(claimWindow({ ...base, claimDurationMinutes: 90 }, D, now).expiresAt.toISOString()).toBe("2026-12-10T11:30:00.000Z");
    expect(claimWindow({ ...base, claimDurationMinutes: null }, D, now).expiresAt.toISOString()).toBe("2026-12-10T16:00:00.000Z");
  });
  it("season claims renew every 24h up to the cap", () => {
    const w = claimWindow({ type: "season", difficulty: null, claimDurationMinutes: null, maxClaimDays: 3 }, D, now);
    expect(w.expiresAt.toISOString()).toBe("2026-12-11T10:00:00.000Z");
    expect(w.maxExpiresAt?.toISOString()).toBe("2026-12-13T10:00:00.000Z");
    const late = new Date(w.maxExpiresAt!.getTime() - 5 * HOUR);
    expect(renewedExpiry(w.maxExpiresAt!, D, late)).toEqual(w.maxExpiresAt);
  });
  it("treats expired active claims as free", () => {
    expect(isClaimLive({ status: "active", expiresAt: "2026-12-10T09:59:00Z" }, now)).toBe(false);
    expect(isClaimLive({ status: "pr_linked", expiresAt: null }, now)).toBe(true);
  });
  it("blocks claims for the right reasons", () => {
    const challenge = { type: "daily" as const, status: "open" as const, unlockAt: "2026-12-10T09:00:00Z", claim: null };
    expect(claimBlockReason({ challenge, memberLiveClaims: [], now })).toBeNull();
    expect(claimBlockReason({ challenge: { ...challenge, unlockAt: "2026-12-10T11:00:00Z" }, memberLiveClaims: [], now })).toBe("not_unlocked");
    expect(claimBlockReason({ challenge: { ...challenge, status: "merged" }, memberLiveClaims: [], now })).toBe("not_claimable");
    expect(claimBlockReason({ challenge: { ...challenge, claim: { status: "active", expiresAt: "2026-12-10T12:00:00Z" } }, memberLiveClaims: [], now })).toBe("already_claimed");
    expect(claimBlockReason({ challenge: { ...challenge, claim: { status: "active", expiresAt: "2026-12-10T09:00:00Z" } }, memberLiveClaims: [], now })).toBeNull();
    expect(claimBlockReason({ challenge, memberLiveClaims: [{ type: "daily" }], now })).toBe("claim_limit");
    expect(claimBlockReason({ challenge, memberLiveClaims: [{ type: "season" }], now })).toBeNull();
  });
  it("only the holder renews a live season claim", () => {
    const claim = { memberId: "m1", status: "active" as const, expiresAt: "2026-12-10T12:00:00Z" };
    expect(canRenew({ type: "season" }, claim, "m1", now)).toBe(true);
    expect(canRenew({ type: "season" }, claim, "m2", now)).toBe(false);
    expect(canRenew({ type: "daily" }, claim, "m1", now)).toBe(false);
  });
});

describe("stars", () => {
  const challenge = { type: "daily" as const, difficulty: "hard" as const, status: "open" as const };
  const claim = { memberId: "m1", status: "active" as const, expiresAt: "2026-12-10T12:00:00Z" };
  it("awards the PR star to the claimer while the claim is live", () => {
    expect(evaluatePrLinked({ challenge, claim, prAuthorId: "m1", linkedAt: t("2026-12-10T11:00:00Z") }))
      .toEqual({ award: { kind: "pr", track: "hard" } });
    expect(evaluatePrLinked({ challenge, claim, prAuthorId: "m2", linkedAt: t("2026-12-10T11:00:00Z") }).award).toBeNull();
    expect(evaluatePrLinked({ challenge, claim, prAuthorId: "m1", linkedAt: t("2026-12-10T13:00:00Z") }).award).toBeNull();
  });
  it("awards the merge star only after a linked PR", () => {
    expect(evaluatePrMerged({ challenge, claim, prAuthorId: "m1" }).award).toBeNull();
    expect(evaluatePrMerged({ challenge, claim: { ...claim, status: "pr_linked" }, prAuthorId: "m1" }).award)
      .toEqual({ kind: "merge", track: "hard" });
  });
  it("maps stars to color keys", () => {
    expect(starColorKey("easy", "pr")).toBe("easy");
    expect(starColorKey("hard", "merge")).toBe("merge");
    expect(starColorKey("season", "pr")).toBe("season-pr");
    expect(starColorKey("season", "merge")).toBe("season-merge");
  });
});

describe("streak", () => {
  it("counts consecutive days and keeps today alive", () => {
    const dates = ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-04"];
    expect(computeStreak(dates, "2026-12-09")).toEqual({ current: 3, best: 3 });
    expect(computeStreak([...dates, "2026-12-09"], "2026-12-09")).toEqual({ current: 4, best: 4 });
    expect(computeStreak(dates, "2026-12-10").current).toBe(0);
  });
});

describe("closing refs", () => {
  it("parses GitHub closing keywords for the same repo", () => {
    const body = "Closes #12, fixes: #13\nresolves vit/app#14 and Fixes https://github.com/vit/app/issues/15\ncloses other/repo#99\nsee #20";
    expect(parseClosingRefs(body, "vit/app").sort()).toEqual([12, 13, 14, 15]);
    expect(parseClosingRefs(null, "vit/app")).toEqual([]);
  });
});

describe("comment", () => {
  it("always appends the GitAdvent footer", () => {
    const c = buildClaimComment({ type: "daily", expiresAt: t("2026-12-10T12:30:00Z"), timezone: "Asia/Kolkata", custom: "On it!" });
    expect(c.startsWith(COMMENT_MARKER)).toBe(true);
    expect(c).toContain("On it!");
    expect(c).toContain("Claimed via GitAdvent");
    expect(c).toMatch(/6:00\s?pm/i);
  });
});

describe("leaderboard", () => {
  it("breaks ties by who got there first", () => {
    const ranked = rankRows([
      { id: "a", stars: 4, lastStarAt: "2026-12-09T10:00:00Z" },
      { id: "b", stars: 4, lastStarAt: "2026-12-09T08:00:00Z" },
      { id: "c", stars: 9, lastStarAt: "2026-12-09T12:00:00Z" },
      { id: "d", stars: 4, lastStarAt: "2026-12-09T08:00:00Z" },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([["c", 1], ["b", 2], ["d", 2], ["a", 4]]);
  });
});

describe("schedule validation", () => {
  it("requires difficulty + day for daily, forbids day for season", () => {
    expect(ScheduleItem.safeParse({ repo: "vit/app", issueNumber: 1, type: "daily" }).success).toBe(false);
    expect(ScheduleItem.safeParse({ repo: "vit/app", issueNumber: 1, type: "daily", difficulty: "easy", dayNumber: 2 }).success).toBe(true);
    expect(ScheduleItem.safeParse({ repo: "vit/app", issueNumber: 1, type: "season", dayNumber: 2 }).success).toBe(false);
    expect(ChallengePatch.safeParse({ autoMerge: true }).success).toBe(true);
  });
});

describe("season lifecycle", () => {
  it("drafts go live or are dropped, live seasons only end, ended is final", () => {
    expect(canChangeSeasonStatus("draft", "active")).toBe(true);
    expect(canChangeSeasonStatus("draft", "ended")).toBe(true);
    expect(canChangeSeasonStatus("active", "ended")).toBe(true);
    expect(canChangeSeasonStatus("active", "active")).toBe(true);
    expect(canChangeSeasonStatus("active", "draft")).toBe(false);
    expect(canChangeSeasonStatus("ended", "active")).toBe(false);
  });
  it("validates season create and patch bodies", () => {
    const base = { name: "S", startsOn: "2027-01-01", lengthDays: 7, unlockTime: "18:00", timezone: "Asia/Kolkata" };
    expect(SeasonCreate.safeParse({ ...base, status: "active" }).success).toBe(true);
    expect(SeasonCreate.safeParse({ ...base, status: "ended" }).success).toBe(false);
    expect(SeasonPatch.safeParse({ status: "active" }).success).toBe(true);
    expect(SeasonPatch.safeParse({ name: "  " }).success).toBe(false);
    expect(SeasonPatch.safeParse({}).success).toBe(false);
  });
});

describe("invite codes", () => {
  it("generates 8 characters from the look-alike-free alphabet", () => {
    for (let i = 0; i < 200; i++) {
      const code = generateInviteCode();
      expect(code).toMatch(/^[A-Z2-9]{8}$/);
      expect(code).not.toMatch(/[01OIL]/);
      expect(isValidInviteCode(code)).toBe(true);
    }
  });
  it("redraws biased bytes and is deterministic with an injected source", () => {
    // 248 is the first byte above the bias limit (31 * 8): skipped, then 0..7 map to A..H.
    const bytes = () => Uint8Array.from([248, 255, 0, 1, 2, 3, 4, 5, 6, 7, 0, 0, 0, 0, 0, 0]);
    expect(generateInviteCode(bytes)).toBe("ABCDEFGH");
    // 30 → '9', 31 wraps back to 'A'.
    expect(generateInviteCode(() => Uint8Array.from([30, 31, 61, 62, 92, 93, 123, 124, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("9A9A9A9A");
  });
  it("draws again when a batch is all biased bytes", () => {
    let calls = 0;
    const bytes = (n: number) => (calls++ === 0 ? new Uint8Array(n).fill(250) : new Uint8Array(n).fill(INVITE_CODE_ALPHABET.length - 1));
    expect(generateInviteCode(bytes)).toBe("99999999");
    expect(calls).toBe(2);
  });
  it("normalizes what members type", () => {
    expect(normalizeInviteCode(" xmas-star ")).toBe("XMASSTAR");
    expect(normalizeInviteCode("xm as - st ar")).toBe("XMASSTAR");
    expect(normalizeInviteCode("XMAS--STAR")).toBe("XMASSTAR");
  });
  it("validates length and alphabet", () => {
    expect(isValidInviteCode("XMASSTAR")).toBe(true);
    expect(isValidInviteCode("XMAS-STAR")).toBe(false); // not normalized
    expect(isValidInviteCode("XMASSTA")).toBe(false);
    expect(isValidInviteCode("XMASSTARS")).toBe(false);
    expect(isValidInviteCode("XMASST0R")).toBe(false);
    expect(isValidInviteCode("XMASSTIL")).toBe(false);
    expect(isValidInviteCode("xmasstar")).toBe(false);
  });
  it("formats as XXXX-XXXX", () => {
    expect(formatInviteCode("XMASSTAR")).toBe("XMAS-STAR");
    expect(formatInviteCode("xmas-star")).toBe("XMAS-STAR");
  });
  it("join requests accept any spacing and case", () => {
    expect(JoinSeasonRequest.parse({ code: " xmas star " }).code).toBe("XMASSTAR");
    expect(JoinSeasonRequest.safeParse({ code: "" }).success).toBe(false);
  });
});

describe("fixtures + highlight", () => {
  it("produce every highlight state the UI needs", () => {
    const f = makeFixtures(t("2026-12-09T10:00:00Z"));
    const all = [...f.today.today, ...f.today.backlog, ...f.today.seasonIssues];
    const states = new Set(all.map((c) => highlightState(c, f.me.id, f.today.dayNumber, f.now)));
    for (const s of ["today", "backlog", "season", "claimed_by_me", "claimed_by_other", "pr_open"]) {
      expect(states).toContain(s);
    }
  });
});

describe("formatRemaining", () => {
  it("formats countdowns", async () => {
    const { formatRemaining } = await import("./time");
    expect(formatRemaining(2 * 86400_000 + 4 * HOUR)).toBe("2d 4h");
    expect(formatRemaining(4 * HOUR + 5 * 60_000)).toBe("4h 05m");
    expect(formatRemaining(12 * 60_000 + 4_000)).toBe("12:04");
    expect(formatRemaining(-1)).toBe("0:00");
  });
});
