/**
 * In-memory fake backend built from fixtures (VITE_MOCK=1). Lets the UI be
 * built and demoed with no API, no Supabase and no GitHub login.
 * State is per extension context (popup / side panel / background).
 */
import { claimBlockReason, claimWindow, isClaimLive, renewedExpiry, type ChallengeView, type ClaimView } from "@gitadvent/shared";
import { makeFixtures } from "@gitadvent/shared/fixtures";
import { ApiClientError, type GitAdventApi } from "./types";

const f = makeFixtures();
const wait = <T>(value: T, ms = 250) => new Promise<T>((r) => setTimeout(() => r(structuredClone(value)), ms));

function all(): ChallengeView[] {
  return [...f.today.today, ...f.today.backlog, ...f.today.seasonIssues, ...f.schedule.challenges.filter((c) => Date.parse(c.unlockAt) > Date.now())];
}
function find(id: string) {
  const c = all().find((c) => c.id === id);
  if (!c) throw new ApiClientError("not_found", "Challenge not found", 404);
  return c;
}
function findByClaim(claimId: string) {
  const c = all().find((c) => c.claim?.id === claimId);
  if (!c?.claim) throw new ApiClientError("not_found", "Claim not found", 404);
  return c as ChallengeView & { claim: ClaimView };
}
function myLiveClaims(now: Date) {
  return all().filter((c) => c.claim && c.claim.member.id === f.me.id && isClaimLive(c.claim, now));
}

export const mockApi: GitAdventApi = {
  exchange: () => wait({ token: "mock-token", member: f.me }),
  me: () => wait({ ...f.meResponse, activeClaims: myLiveClaims(new Date()) }),
  today: () => wait(f.today),
  // Fixtures are mapped onto whatever repo you're browsing (issues #41–#47),
  // so highlights can be tried on any real repo with that many issues.
  repoChallenges: (repo) =>
    wait({
      challenges: all()
        .filter((c) => Date.parse(c.unlockAt) <= Date.now())
        .map((c) => ({ ...c, repo, url: `https://github.com/${repo}/issues/${c.issueNumber}` })),
      todayDayNumber: f.today.dayNumber,
    }),

  claim: async (id) => {
    const now = new Date();
    const c = find(id);
    const block = claimBlockReason({ challenge: c, memberLiveClaims: myLiveClaims(now), now });
    if (block) throw new ApiClientError(block, `Can't claim: ${block.replace("_", " ")}`, 409);
    const w = claimWindow(c, f.season.defaults, now);
    c.claim = {
      id: `mock-claim-${Date.now()}`,
      member: f.me,
      status: "active",
      claimedAt: now.toISOString(),
      expiresAt: w.expiresAt.toISOString(),
      maxExpiresAt: w.maxExpiresAt?.toISOString() ?? null,
      lastRenewedAt: now.toISOString(),
      prNumber: null,
    };
    return wait({ challenge: c }, 600);
  },
  renew: async (claimId) => {
    const c = findByClaim(claimId);
    const now = new Date();
    if (c.type !== "season" || !c.claim.maxExpiresAt) throw new ApiClientError("not_renewable", "Only season claims renew", 409);
    c.claim.expiresAt = renewedExpiry(new Date(c.claim.maxExpiresAt), f.season.defaults, now).toISOString();
    c.claim.lastRenewedAt = now.toISOString();
    return wait({ challenge: c });
  },
  release: async (claimId) => {
    const c: ChallengeView = findByClaim(claimId);
    c.claim = null;
    return wait({ challenge: c });
  },

  leaderboard: (_seasonId, track) => wait({ ...f.leaderboard, track }),
  calendar: () => wait(f.calendar),
  schedule: () => wait(f.schedule),
  patchChallenge: async (id, patch) => {
    const c = find(id);
    Object.assign(c, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
    return wait(c);
  },
  deleteChallenge: async (id) => {
    f.schedule.challenges = f.schedule.challenges.filter((c) => c.id !== id);
    await wait(null);
  },
  seasons: () => wait({ seasons: [f.season] }),
  createSeason: (_org, body) => wait({ ...f.season, ...body, defaults: body.defaults ?? f.season.defaults, id: "season-new", status: body.status ?? "draft" }),
  patchSeason: (_id, patch) => wait(Object.assign(f.season, patch)),
  createApiKey: () => wait({ id: "key-1", prefix: "ga_live_ab12", key: "ga_live_ab12_mock_secret_shown_once" }),
};
