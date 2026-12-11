/**
 * In-memory fake backend built from fixtures (VITE_MOCK=1). Lets the UI be
 * built and demoed with no API, no Supabase and no GitHub login.
 * State is per extension context (popup / side panel / background).
 *
 * Invite codes: XMAS-STAR joins the fixture season, PAST-WNTR is an ended
 * season. VITE_MOCK_ONBOARDING=1 starts with no season joined (the onboarding screen).
 */
import {
  claimBlockReason,
  claimWindow,
  formatInviteCode,
  generateInviteCode,
  isClaimLive,
  isValidInviteCode,
  normalizeInviteCode,
  renewedExpiry,
  type ChallengeView,
  type ClaimView,
  type ManagedSeason,
} from "@gitadvent/shared";
import { makeFixtures } from "@gitadvent/shared/fixtures";
import { ApiClientError, type GitAdventApi } from "./types";

const f = makeFixtures();
/** Every season the mock knows, with its code. The fixture season is also f.schedule.season. */
const seasons: ManagedSeason[] = [
  f.managedSeason,
  { ...f.season, id: "season-ended", name: "Winter Season 2025", status: "ended", inviteCode: "PAST-WNTR" },
];
const joined = new Set<string>(import.meta.env.VITE_MOCK_ONBOARDING === "1" ? [] : [f.season.id]);
const isMember = () => joined.has(f.season.id);
const asSeason = ({ inviteCode: _code, ...season }: ManagedSeason) => season;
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
  me: () => {
    const joinedSeasons = seasons.filter((s) => joined.has(s.id) && s.status !== "ended").map(asSeason);
    const orgs = [...new Set([...joinedSeasons.map((s) => s.orgLogin), ...f.meResponse.maintainerOf])];
    return wait({ ...f.meResponse, activeClaims: myLiveClaims(new Date()), joinedSeasons, orgs });
  },
  today: () => wait(f.today),
  // Fixtures are mapped onto whatever repo you're browsing (issues #41–#47),
  // so highlights can be tried on any real repo with that many issues.
  repoChallenges: (repo) =>
    wait({
      challenges: (isMember() ? all() : [])
        .filter((c) => Date.parse(c.unlockAt) <= Date.now())
        .map((c) => ({ ...c, repo, url: `https://github.com/${repo}/issues/${c.issueNumber}` })),
      todayDayNumber: f.today.dayNumber,
    }),

  claim: async (id) => {
    const now = new Date();
    const c = find(id);
    if (!isMember()) throw new ApiClientError("not_a_member", "Join this season's leaderboard with its invite code before claiming", 403);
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

  joinSeason: async ({ code }) => {
    const normalized = normalizeInviteCode(code);
    const season = isValidInviteCode(normalized) ? seasons.find((s) => normalizeInviteCode(s.inviteCode) === normalized) : undefined;
    if (!season) throw new ApiClientError("invalid_code", "No season has that invite code. Check it with your maintainer", 404);
    if (season.status === "ended") throw new ApiClientError("season_ended", `${season.name} has ended, so it can't be joined any more`, 409);
    const alreadyMember = joined.has(season.id);
    joined.add(season.id);
    return wait({ season: asSeason(season), alreadyMember }, 500);
  },

  leaderboard: (_seasonId, track) =>
    wait({ ...f.leaderboard, track, rows: isMember() ? f.leaderboard.rows : f.leaderboard.rows.filter((r) => r.member.id !== f.me.id) }),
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
  seasons: () => wait({ seasons: seasons.filter((s) => s.orgLogin === f.season.orgLogin) }),
  createSeason: (_org, body) => {
    const created: ManagedSeason = {
      ...f.season,
      ...body,
      defaults: body.defaults ?? f.season.defaults,
      id: `season-${Date.now()}`,
      status: body.status ?? "active",
      inviteCode: formatInviteCode(generateInviteCode()),
    };
    seasons.push(created);
    joined.add(created.id); // the creator joins
    return wait(created);
  },
  patchSeason: (id, patch) => {
    const season = seasons.find((s) => s.id === id) ?? f.managedSeason;
    Object.assign(season, patch);
    if (season.id === f.season.id) Object.assign(f.season, patch);
    return wait(season);
  },
  rotateInviteCode: (seasonId) => {
    const season = seasons.find((s) => s.id === seasonId);
    if (!season) throw new ApiClientError("not_found", "Season not found", 404);
    season.inviteCode = formatInviteCode(generateInviteCode());
    return wait({ seasonId, inviteCode: season.inviteCode });
  },
  createApiKey: () => wait({ id: "key-1", prefix: "ga_live_ab12", key: "ga_live_ab12_mock_secret_shown_once" }),
};
