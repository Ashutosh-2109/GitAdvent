/**
 * Seeds the SHARED Supabase project with real demo data from GitHub.
 * Idempotent: every row is upserted on its unique key, so a second run changes nothing
 * (except the --unlock-in issue, which moves to now + N again).
 *
 *   pnpm seed:demo                    # seed / refresh
 *   pnpm seed:demo --unlock-in 5      # one extra daily issue unlocks 5 minutes from now
 *   pnpm seed:demo --reset            # delete THIS season's claims, stars, challenges, then re-seed (asks first)
 *   pnpm seed:demo --delete-fixture-org   # remove the fake seed.sql org from the remote DB (asks first)
 *   --yes                             # skip the confirmation prompts
 *
 * Placement (D = current season day, from seasonDayAt):
 *   day D      one easy, one medium, one hard, all unclaimed
 *   days 1..D-1  the rest of the daily issues, 1–2 per day (backlog); ghosts hold the only claims/stars
 *   day D+1    one daily issue, hidden until tomorrow's unlock
 *   spare      one daily issue: day D+2 normally, or unlocks at now + N with --unlock-in N
 *   season     season issues, unlock with day 1
 */
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { App } from "@octokit/app";
import {
  addDays,
  claimWindow,
  formatInviteCode,
  formatDeadline,
  localDate,
  SeasonDefaults,
  seasonDayAt,
  trackFor,
  unlockAtForDay,
  HOUR,
  type ChallengeStatus,
  type ChallengeType,
  type ClaimStatus,
  type Difficulty,
  type StarKind,
} from "@gitadvent/shared";
import { db } from "../src/db";
import { env } from "../src/env";
import { installationOctokit } from "../src/github/app";
import {
  DEMO_CLAIMER,
  DEMO_ISSUE_PLAN,
  DEMO_OWNER,
  DEMO_REPO,
  difficultyLabel,
  FIXTURE_ORG,
  GHOST_AVATAR,
  GHOSTS,
  parseIssuePlan,
  SEASON,
  splitRepo,
} from "./demo-config";

const { values: args } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: {
    "unlock-in": { type: "string" },
    reset: { type: "boolean", default: false },
    "delete-fixture-org": { type: "boolean", default: false },
    yes: { type: "boolean", default: false },
  },
});
const unlockInMinutes = args["unlock-in"] === undefined ? null : Number(args["unlock-in"]);
if (unlockInMinutes !== null && !(Number.isFinite(unlockInMinutes) && unlockInMinutes > 0)) {
  throw new Error(`--unlock-in needs a positive number of minutes, got "${args["unlock-in"]}"`);
}

const now = new Date();
const plan = parseIssuePlan(DEMO_ISSUE_PLAN);
const { owner, repo } = splitRepo(DEMO_REPO);
if (plan.repo.toLowerCase() !== DEMO_REPO.toLowerCase()) {
  throw new Error(`Issue plan is for ${plan.repo}, but DEMO_REPO is ${DEMO_REPO}`);
}
if (owner.toLowerCase() !== DEMO_OWNER.toLowerCase()) {
  throw new Error(`DEMO_REPO ${DEMO_REPO} is not owned by DEMO_OWNER ${DEMO_OWNER}`);
}

type DbResult = { data: unknown; error: { message: string } | null };
/** Throws on a DB error; returns `data`, which may be null (writes, maybeSingle). */
function check<R extends DbResult>(res: R, what: string): R["data"] {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}
/** Like check(), for reads that always return data. */
function must<R extends DbResult>(res: R, what: string): NonNullable<R["data"]> {
  const data = check(res, what);
  if (data === null || data === undefined) throw new Error(`${what}: no data returned`);
  return data as NonNullable<R["data"]>;
}

async function confirm(question: string): Promise<boolean> {
  if (args.yes) return true;
  if (!process.stdin.isTTY) {
    console.log(`${question}\n  No terminal to ask on; re-run interactively, or add --yes once you're sure.`);
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [y/N] `);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

const COUNTED = ["orgs", "repos", "members", "org_roles", "seasons", "challenges", "claims", "stars"] as const;
async function rowCounts(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of COUNTED) {
    const { count, error, status } = await db().from(t).select("*", { count: "exact" }).limit(1);
    if (error || status >= 400) throw new Error(`count ${t}: ${error?.message ?? `HTTP ${status}`}`);
    out[t] = count ?? 0;
  }
  return out;
}

const before = await rowCounts();
console.log("Row counts before:", before);

// ---------- 0. the fake local fixture org must not be on the shared project ----------

const fixtureOrgs = must(
  await db()
    .from("orgs")
    .select("id, github_org_id, login")
    .or(`github_org_id.eq.${FIXTURE_ORG.githubOrgId},login.eq.${FIXTURE_ORG.login}`),
  "look up fixture org",
);
if (fixtureOrgs.length > 0) {
  console.log(`\nThe fake fixture org from seed.sql is on the remote DB: ${fixtureOrgs.map((o) => o.login).join(", ")}`);
  console.log("Deleting it cascades to its repos, seasons, challenges, claims, stars and roles.");
  if (!args["delete-fixture-org"]) {
    console.log("Nothing changed. Re-run with --delete-fixture-org to remove it (you'll be asked to confirm).");
    process.exit(2);
  }
  if (!(await confirm("Delete the fixture org?"))) process.exit(2);
  check(
    await db()
      .from("orgs")
      .delete()
      .in(
        "id",
        fixtureOrgs.map((o) => o.id),
      ),
    "delete fixture org",
  );
  console.log("Deleted the fixture org.");
}

// ---------- 1. real data from GitHub (installation token) ----------

const app = new App({ appId: env.githubAppId(), privateKey: env.githubPrivateKey() });
const { data: installation } = await app.octokit.request("GET /users/{username}/installation", { username: owner });
const gh = await installationOctokit(Number(installation.id));

const ownerUser = (await gh.request("GET /users/{username}", { username: owner })).data;
const repoData = (await gh.request("GET /repos/{owner}/{repo}", { owner, repo })).data;
const claimerUser =
  DEMO_CLAIMER === "none" ? null : (await gh.request("GET /users/{username}", { username: DEMO_CLAIMER })).data;

type Issue = { number: number; nodeId: string; title: string; url: string; labels: string[] };
const issues = new Map<number, Issue>();
for (const n of plan.all) {
  const { data } = await gh.request("GET /repos/{owner}/{repo}/issues/{issue_number}", {
    owner,
    repo,
    issue_number: n,
  });
  if (data.pull_request || data.state !== "open") {
    console.log(`⚠️  skipping #${n}: ${data.pull_request ? "it is a pull request" : `it is ${data.state}`}`);
    continue;
  }
  issues.set(n, {
    number: n,
    nodeId: data.node_id,
    title: data.title,
    url: data.html_url,
    labels: data.labels.map((l) => (typeof l === "string" ? l : (l.name ?? ""))),
  });
}

// ---------- 2. org, repo, members, roles ----------

const org = must(
  await db()
    .from("orgs")
    .upsert(
      { github_org_id: Number(ownerUser.id), login: ownerUser.login, installation_id: Number(installation.id) },
      { onConflict: "github_org_id" },
    )
    .select("id")
    .single(),
  "upsert org",
);

const repoRow = must(
  await db()
    .from("repos")
    .upsert(
      { org_id: org.id, github_repo_id: Number(repoData.id), full_name: repoData.full_name, enabled: true },
      { onConflict: "github_repo_id" },
    )
    .select("id")
    .single(),
  "upsert repo",
);

const memberInputs = [
  { github_user_id: Number(ownerUser.id), login: ownerUser.login, avatar_url: ownerUser.avatar_url, role: "maintainer" as const },
  ...(claimerUser
    ? [{ github_user_id: Number(claimerUser.id), login: claimerUser.login, avatar_url: claimerUser.avatar_url, role: "member" as const }]
    : []),
  ...GHOSTS.map((g) => ({ github_user_id: g.githubUserId, login: g.login, avatar_url: GHOST_AVATAR, role: "member" as const })),
];
const members = must(
  await db()
    .from("members")
    .upsert(
      memberInputs.map(({ role: _role, ...m }) => m),
      { onConflict: "github_user_id" },
    )
    .select("id, github_user_id, login"),
  "upsert members",
);
const memberIdByGithubId = new Map(members.map((m) => [m.github_user_id, m.id]));
const loginByMemberId = new Map(members.map((m) => [m.id, m.login]));
check(
  await db()
    .from("org_roles")
    .upsert(
      memberInputs.map((m) => ({
        org_id: org.id,
        member_id: memberIdByGithubId.get(m.github_user_id)!,
        role: m.role,
        checked_at: now.toISOString(),
      })),
      { onConflict: "org_id,member_id" },
    ),
  "upsert org_roles",
);
const ghostIds = GHOSTS.map((g) => memberIdByGithubId.get(g.githubUserId)!);

// ---------- 3. season ----------

const startsOn = addDays(localDate(now, SEASON.timezone), -SEASON.startedDaysAgo);
const seasonFields = {
  org_id: org.id,
  name: SEASON.name,
  starts_on: startsOn,
  length_days: SEASON.lengthDays,
  unlock_time: SEASON.unlockTime,
  timezone: SEASON.timezone,
  status: "active" as const,
};
const existingSeason = check(
  await db().from("seasons").select("id").eq("org_id", org.id).eq("name", SEASON.name).maybeSingle(),
  "find season",
);
const season = must(
  existingSeason
    ? await db().from("seasons").update(seasonFields).eq("id", existingSeason.id).select("id, defaults, invite_code").single()
    : await db().from("seasons").insert(seasonFields).select("id, defaults, invite_code").single(),
  "upsert season",
);
const defaults = SeasonDefaults.parse(season.defaults);
const ownerMemberId = memberIdByGithubId.get(Number(ownerUser.id))!;

// Season membership (invite codes): the owner and the ghosts, who hold the seeded claims and stars.
// The claimer is left out on purpose: they join on stage with the invite code printed below.
check(
  await db()
    .from("season_members")
    .upsert(
      [ownerMemberId, ...ghostIds].map((member_id) => ({ season_id: season.id, member_id })),
      { onConflict: "season_id,member_id", ignoreDuplicates: true },
    ),
  "upsert season members",
);
const clock = {
  startsOn,
  lengthDays: SEASON.lengthDays,
  unlockTime: SEASON.unlockTime,
  timezone: SEASON.timezone,
};
const D = seasonDayAt(clock, now);
if (D === null) throw new Error("Season is not running right now (seasonDayAt returned null)");
if (D < 2) throw new Error(`Season day is ${D}; the backlog needs at least one earlier day`);

// ---------- 4. --reset ----------

if (args.reset) {
  const existing = must(
    await db().from("challenges").select("id").eq("season_id", season.id),
    "list season challenges",
  );
  console.log(
    `\n--reset deletes ${existing.length} challenges of "${SEASON.name}" (${ownerUser.login}) and their claims and stars.`,
  );
  if (!(await confirm("Delete them and re-seed?"))) process.exit(2);
  check(await db().from("stars").delete().eq("season_id", season.id), "delete stars");
  check(
    await db()
      .from("claims")
      .delete()
      .in(
        "challenge_id",
        existing.map((c) => c.id),
      ),
    "delete claims",
  );
  check(await db().from("challenges").delete().eq("season_id", season.id), "delete challenges");
  console.log("Deleted. Re-seeding…");
}

// ---------- 5. placement ----------

type Slot = "today" | "backlog" | "tomorrow" | "unlock-in" | "later" | "season";
type Placed = {
  issue: Issue;
  type: ChallengeType;
  difficulty: Difficulty | null;
  difficultySource: "label" | "plan" | null;
  dayNumber: number | null;
  unlockAt: Date;
  slot: Slot;
};

const tiny = new Set(plan.demoTiny);
const dailies = [...issues.values()]
  .filter((i) => plan.sizes.has(i.number))
  .map((issue) => {
    const label = difficultyLabel(issue.labels);
    return { issue, difficulty: label ?? plan.sizes.get(issue.number)!, source: label ? ("label" as const) : ("plan" as const) };
  });
type Daily = (typeof dailies)[number];

const placed: Placed[] = [];
const place = (d: Daily, dayNumber: number, slot: Slot, unlockAt = unlockAtForDay(clock, dayNumber)) => {
  if (dayNumber > SEASON.lengthDays) throw new Error(`#${d.issue.number} would land on day ${dayNumber} > season length`);
  placed.push({
    issue: d.issue,
    type: "daily",
    difficulty: d.difficulty,
    difficultySource: d.source,
    dayNumber,
    unlockAt,
    slot,
  });
};

// Day D: one per difficulty. Prefer demo_tiny, then maintainer-labeled, then lowest number.
let pool = [...dailies];
for (const diff of ["easy", "medium", "hard"] as const) {
  const pick = pool
    .filter((d) => d.difficulty === diff)
    .sort(
      (a, b) =>
        Number(tiny.has(b.issue.number)) - Number(tiny.has(a.issue.number)) ||
        Number(b.source === "label") - Number(a.source === "label") ||
        a.issue.number - b.issue.number,
    )[0];
  if (!pick) throw new Error(`No ${diff} daily issue available for day ${D}`);
  place(pick, D, "today");
  pool = pool.filter((d) => d !== pick);
}

// Tomorrow + spare: take from the most plentiful difficulty so the backlog keeps every track.
function takeReserve(): Daily {
  const counts = new Map<Difficulty, Daily[]>();
  for (const d of pool) if (!tiny.has(d.issue.number)) counts.set(d.difficulty, [...(counts.get(d.difficulty) ?? []), d]);
  const order: Difficulty[] = ["medium", "easy", "hard"];
  const best = order
    .filter((k) => counts.has(k))
    .sort((a, b) => counts.get(b)!.length - counts.get(a)!.length)[0];
  if (!best) throw new Error("Not enough daily issues for tomorrow + the spare");
  const pick = counts.get(best)!.sort((a, b) => b.issue.number - a.issue.number)[0]!;
  pool = pool.filter((d) => d !== pick);
  return pick;
}
const tomorrow = takeReserve();
const spare = takeReserve();
place(tomorrow, D + 1, "tomorrow");

// Backlog: days 1..D-1, at most 2 per day, round-robin by issue number. Overflow goes to later (hidden) days.
const backlogDays = D - 1;
pool.sort((a, b) => a.issue.number - b.issue.number);
let laterDay = D + 2;
pool.forEach((d, i) => {
  if (i < backlogDays * 2) place(d, 1 + (i % backlogDays), "backlog");
  else place(d, laterDay++, "later");
});

if (unlockInMinutes !== null) {
  place(spare, D, "unlock-in", new Date(now.getTime() + unlockInMinutes * 60_000));
} else {
  place(spare, laterDay, "later");
}

for (const n of plan.season) {
  const issue = issues.get(n);
  if (!issue) continue;
  placed.push({
    issue,
    type: "season",
    difficulty: null,
    difficultySource: null,
    dayNumber: null,
    unlockAt: unlockAtForDay(clock, 1),
    slot: "season",
  });
}

function rationale(p: Placed): string {
  const why =
    p.difficultySource === "label"
      ? `Maintainer label "difficulty: ${p.difficulty}".`
      : p.difficultySource === "plan"
        ? `No difficulty label; sized ${p.difficulty} in the issue plan.`
        : "Multi-day feature; season track.";
  const where: Record<Slot, string> = {
    today: `Day ${p.dayNumber} slot (today).`,
    backlog: `Backlog from day ${p.dayNumber}.`,
    tomorrow: `Day ${p.dayNumber}: hidden until tomorrow's unlock.`,
    "unlock-in": `Demo rehearsal: unlocks ${unlockInMinutes} min after seeding.`,
    later: `Day ${p.dayNumber}: hidden until it unlocks.`,
    season: `Live all season; renew daily, up to ${SEASON.maxClaimDays} days.`,
  };
  const keep = tiny.has(p.issue.number) ? " Tiny demo issue: kept unclaimed for the live demo." : "";
  return `${why} ${where[p.slot]}${keep}`;
}

// ---------- 6. ghost claims and stars (backlog only) ----------

type GhostOutcome = {
  placed: Placed;
  memberId: string;
  claimStatus: ClaimStatus;
  challengeStatus: ChallengeStatus;
  claimedAt: Date;
  expiresAt: Date;
  stars: { kind: StarKind; earnedAt: Date }[];
};
const latest = new Date(now.getTime() - 60_000);
const notAfterNow = (d: Date) => (d > latest ? latest : d);

const ghostable = placed
  .filter((p) => p.slot === "backlog" && !tiny.has(p.issue.number))
  .sort((a, b) => a.dayNumber! - b.dayNumber! || a.issue.number - b.issue.number);
const outcomes: GhostOutcome[] = ghostable.map((p, i) => {
  const ghost = i % GHOSTS.length;
  const prOnly = ghost === GHOSTS.length - 1; // the last ghost has an open PR, not yet merged
  const claimedAt = notAfterNow(new Date(p.unlockAt.getTime() + 1 * HOUR));
  const { expiresAt } = claimWindow(
    { type: "daily", difficulty: p.difficulty, claimDurationMinutes: null, maxClaimDays: null },
    defaults,
    claimedAt,
  );
  const prAt = notAfterNow(new Date(claimedAt.getTime() + 2 * HOUR)); // inside every default claim window
  const mergeAt = notAfterNow(new Date(p.unlockAt.getTime() + 20 * HOUR)); // next IST day
  return {
    placed: p,
    memberId: ghostIds[ghost]!,
    claimStatus: prOnly ? "pr_linked" : "done",
    challengeStatus: prOnly ? "pr_open" : "merged",
    claimedAt,
    expiresAt,
    stars: prOnly
      ? [{ kind: "pr", earnedAt: prAt }]
      : [
          { kind: "pr", earnedAt: prAt },
          { kind: "merge", earnedAt: mergeAt },
        ],
  };
});
const statusByIssue = new Map(outcomes.map((o) => [o.placed.issue.number, o.challengeStatus]));

// ---------- 7. write challenges ----------

const challengeRows = must(
  await db()
    .from("challenges")
    .upsert(
      placed.map((p) => ({
        season_id: season.id,
        repo_id: repoRow.id,
        issue_number: p.issue.number,
        issue_node_id: p.issue.nodeId,
        title: p.issue.title,
        url: p.issue.url,
        type: p.type,
        difficulty: p.difficulty,
        day_number: p.dayNumber,
        unlock_at: p.unlockAt.toISOString(),
        claim_duration_minutes: null,
        max_claim_days: p.type === "season" ? SEASON.maxClaimDays : null,
        auto_merge: false,
        status: statusByIssue.get(p.issue.number) ?? "open",
        source: "agent" as const,
        agent_rationale: rationale(p),
      })),
      { onConflict: "season_id,repo_id,issue_number" },
    )
    .select("id, issue_number"),
  "upsert challenges",
);
const challengeIdByIssue = new Map(challengeRows.map((c) => [c.issue_number, c.id]));
const seasonChallengeIds = must(
  await db().from("challenges").select("id").eq("season_id", season.id),
  "list season challenges",
).map((c) => c.id);

// ---------- 8. write claims and stars (ghosts only) ----------

const wantedClaims = new Set(outcomes.map((o) => `${challengeIdByIssue.get(o.placed.issue.number)}|${o.memberId}`));
const ghostClaims = must(
  await db()
    .from("claims")
    .select("id, challenge_id, member_id")
    .in("member_id", ghostIds)
    .in("challenge_id", seasonChallengeIds),
  "list ghost claims",
);
// Drop ghost claims that no longer match the plan (e.g. after the season day moved), and duplicates.
const keptClaimId = new Map<string, string>();
const staleClaimIds: string[] = [];
for (const c of ghostClaims) {
  const key = `${c.challenge_id}|${c.member_id}`;
  if (wantedClaims.has(key) && !keptClaimId.has(key)) keptClaimId.set(key, c.id);
  else staleClaimIds.push(c.id);
}
if (staleClaimIds.length) check(await db().from("claims").delete().in("id", staleClaimIds), "delete stale ghost claims");

for (const o of outcomes) {
  const challengeId = challengeIdByIssue.get(o.placed.issue.number)!;
  const row = {
    challenge_id: challengeId,
    member_id: o.memberId,
    status: o.claimStatus,
    claimed_at: o.claimedAt.toISOString(),
    expires_at: o.expiresAt.toISOString(),
    max_expires_at: null,
    last_renewed_at: o.claimedAt.toISOString(),
  };
  const id = keptClaimId.get(`${challengeId}|${o.memberId}`);
  const res = id ? await db().from("claims").update(row).eq("id", id) : await db().from("claims").insert(row);
  if (res.error?.code === "23505") {
    throw new Error(`#${o.placed.issue.number} already has a live claim by someone else; release it or use --reset`);
  }
  check(res, `write claim for #${o.placed.issue.number}`);
}

const wantedStars = outcomes.flatMap((o) =>
  o.stars.map((s) => ({
    member_id: o.memberId,
    season_id: season.id,
    challenge_id: challengeIdByIssue.get(o.placed.issue.number)!,
    kind: s.kind,
    track: trackFor(o.placed),
    earned_at: s.earnedAt.toISOString(),
    earned_on: localDate(s.earnedAt, SEASON.timezone),
  })),
);
const wantedStarKeys = new Set(wantedStars.map((s) => `${s.member_id}|${s.challenge_id}|${s.kind}`));
const ghostStars = must(
  await db().from("stars").select("id, member_id, challenge_id, kind").eq("season_id", season.id).in("member_id", ghostIds),
  "list ghost stars",
);
const staleStarIds = ghostStars
  .filter((s) => !wantedStarKeys.has(`${s.member_id}|${s.challenge_id}|${s.kind}`))
  .map((s) => s.id);
if (staleStarIds.length) check(await db().from("stars").delete().in("id", staleStarIds), "delete stale ghost stars");
if (wantedStars.length) {
  check(
    await db().from("stars").upsert(wantedStars, { onConflict: "member_id,challenge_id,kind" }),
    "upsert stars",
  );
}

// ---------- 9. summary ----------

const after = await rowCounts();
console.log("\nRow counts after: ", after);

const liveClaims = must(
  await db()
    .from("claims")
    .select("challenge_id, member_id, status, expires_at")
    .in("challenge_id", seasonChallengeIds)
    .in("status", ["active", "pr_linked"]),
  "list live claims",
).filter((c) => c.status === "pr_linked" || (c.expires_at !== null && new Date(c.expires_at) > now));
const claimedBy = new Map(liveClaims.map((c) => [c.challenge_id, c.member_id]));
const ghostOutcomeByIssue = new Map(outcomes.map((o) => [o.placed.issue.number, o]));

// Real accounts testing claims can leave live claims behind; the demo needs these slots free.
for (const p of placed) {
  const holder = claimedBy.get(challengeIdByIssue.get(p.issue.number)!);
  if (holder && (p.slot !== "backlog" || tiny.has(p.issue.number))) {
    console.log(`⚠️  #${p.issue.number} (${p.slot}) has a live claim by ${loginByMemberId.get(holder) ?? holder}`);
  }
}

const slotOrder: Record<Slot, number> = { backlog: 0, today: 1, "unlock-in": 2, tomorrow: 3, later: 4, season: 5 };
const rows = [...placed]
  .sort(
    (a, b) =>
      slotOrder[a.slot] - slotOrder[b.slot] || (a.dayNumber ?? 0) - (b.dayNumber ?? 0) || a.issue.number - b.issue.number,
  )
  .map((p) => {
    const o = ghostOutcomeByIssue.get(p.issue.number);
    const holder = claimedBy.get(challengeIdByIssue.get(p.issue.number)!);
    return {
      day: p.dayNumber === null ? "—" : String(p.dayNumber),
      slot: p.slot,
      type: p.type,
      difficulty: p.difficulty ? `${p.difficulty} (${p.difficultySource})` : "—",
      issue: p.issue.url,
      unlock: formatDeadline(p.unlockAt, SEASON.timezone) + (p.unlockAt <= now ? "" : "  [hidden]"),
      claimedBy: o
        ? `${loginByMemberId.get(o.memberId)} (${o.claimStatus}, ${o.stars.map((s) => s.kind).join("+")})`
        : holder
          ? `${loginByMemberId.get(holder)} (live)`
          : tiny.has(p.issue.number)
            ? "— (demo_tiny)"
            : "—",
    };
  });
const cols = ["day", "slot", "type", "difficulty", "issue", "unlock", "claimedBy"] as const;
const width = Object.fromEntries(cols.map((c) => [c, Math.max(c.length, ...rows.map((r) => r[c].length))]));
const line = (r: Record<(typeof cols)[number], string>) => cols.map((c) => r[c].padEnd(width[c]!)).join(" | ");
console.log(`\n${SEASON.name}: ${ownerUser.login}, starts ${startsOn}, today is day ${D} of ${SEASON.lengthDays}`);
console.log(`Invite code: ${formatInviteCode(season.invite_code)} (members join with it before they can claim)\n`);
console.log(line(Object.fromEntries(cols.map((c) => [c, c])) as Record<(typeof cols)[number], string>));
console.log(cols.map((c) => "-".repeat(width[c]!)).join("-|-"));
for (const r of rows) console.log(line(r));
