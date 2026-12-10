/**
 * POST /webhooks/github: verify, dedupe on webhook_deliveries, then turn PR,
 * issue and installation events into stars and claim/challenge transitions.
 * Star decisions come from @gitadvent/shared (evaluatePrLinked / evaluatePrMerged).
 * Stars are idempotent via unique(member, challenge, kind) and every status
 * change is conditional, so replaying a delivery after a partial failure is safe.
 */
import type { Context } from "hono";
import { db, githubApp, installationOctokit, mergePolicy } from "@gitadvent/core";
import {
  buildPrLinkedComment,
  evaluatePrLinked,
  evaluatePrMerged,
  localDate,
  parseClosingRefs,
  type ChallengeStatus,
  type ChallengeType,
  type ClaimStatus,
  type Difficulty,
  type StarKind,
  type Track,
} from "@gitadvent/shared";
import { LIVE_CLAIM_STATUSES, PG_UNIQUE_VIOLATION, maybe, must } from "../data";
import { editComment, logGithub, releaseLiveClaim, splitRepo } from "./claims";

// ---------- payloads (only the fields we read) ----------

type GhRepo = { id: number; full_name: string };

type PullRequestEvent = {
  action: string;
  installation: { id: number };
  repository: GhRepo;
  pull_request: {
    number: number;
    body: string | null;
    user: { id: number; login: string };
    head: { sha: string };
    created_at: string;
    updated_at: string;
    merged: boolean;
    merged_at: string | null;
  };
};

type IssuesEvent = { action: string; repository: GhRepo; issue: { number: number } };

type InstallationEvent = {
  action: string;
  installation: { id: number; account: { id: number; login: string } };
  repositories?: GhRepo[];
  repositories_added?: GhRepo[];
  repositories_removed?: GhRepo[];
};

// ---------- entry ----------

export async function githubWebhook(c: Context) {
  const body = await c.req.text();
  const signature = c.req.header("x-hub-signature-256");
  // verify() throws (rather than returning false) on a missing or malformed signature.
  const valid = !!signature && (await githubApp().webhooks.verify(body, signature).catch(() => false));
  if (!valid) return c.json({ code: "forbidden", message: "Bad signature" }, 401);
  const event = c.req.header("x-github-event");
  const delivery = c.req.header("x-github-delivery");
  if (!event || !delivery) return c.json({ code: "validation", message: "Missing X-GitHub-Event or X-GitHub-Delivery" }, 400);

  const recorded = await db().from("webhook_deliveries").insert({ delivery_id: delivery, event });
  if (recorded.error?.code === PG_UNIQUE_VIOLATION) {
    console.log(`[webhook] ${event} ${delivery}: duplicate, skipped`);
    return c.json({ ok: true, duplicate: true });
  }
  if (recorded.error) throw new Error(`record delivery: ${recorded.error.message}`);

  try {
    const payload = JSON.parse(body) as { action?: string };
    const result = await dispatch(event, payload);
    console.log(`[webhook] ${event}.${payload.action ?? ""} ${delivery}: ${result}`);
    return c.json({ ok: true, result });
  } catch (e) {
    // Forget the delivery so "Redeliver" in the App settings retries it.
    await db().from("webhook_deliveries").delete().eq("delivery_id", delivery);
    throw e;
  }
}

async function dispatch(event: string, payload: { action?: string }): Promise<string> {
  const action = payload.action;
  switch (event) {
    case "pull_request": {
      const p = payload as PullRequestEvent;
      if (action === "opened" || action === "edited" || action === "reopened") return onPrLinked(p);
      if (action === "closed") return p.pull_request.merged ? onPrMerged(p) : onPrClosed(p);
      return "ignored action";
    }
    case "issues":
      return action === "closed" ? onIssueClosed(payload as IssuesEvent) : "ignored action";
    case "installation":
    case "installation_repositories":
      return onInstallation(payload as InstallationEvent);
    default:
      return "ignored event";
  }
}

// ---------- loaders ----------

const CHALLENGE_COLUMNS = "id, season_id, issue_number, type, difficulty, status, auto_merge, seasons!inner(timezone)";

type Challenge = {
  id: string;
  season_id: string;
  issue_number: number;
  type: ChallengeType;
  difficulty: Difficulty | null;
  status: ChallengeStatus;
  auto_merge: boolean;
  seasons: { timezone: string };
};

type LiveClaim = {
  id: string;
  challenge_id: string;
  member_id: string;
  status: ClaimStatus;
  expires_at: string | null;
  comment_id: number | null;
  custom_comment: string | null;
  pr_number: number | null;
};

/** Tracked, enabled repo for a GitHub repository id. */
async function loadRepo(githubRepoId: number) {
  const repo = maybe(
    await db().from("repos").select("id, full_name, enabled").eq("github_repo_id", githubRepoId).maybeSingle(),
    "load repo",
  );
  return repo?.enabled ? repo : null;
}

async function loadMemberId(githubUserId: number): Promise<string | null> {
  const member = maybe(await db().from("members").select("id").eq("github_user_id", githubUserId).maybeSingle(), "load member");
  return member?.id ?? null;
}

async function challengesByIssue(repoId: string, issueNumbers: number[]): Promise<Challenge[]> {
  if (issueNumbers.length === 0) return [];
  return must(
    await db().from("challenges").select(CHALLENGE_COLUMNS).eq("repo_id", repoId).in("issue_number", issueNumbers),
    "load linked challenges",
  );
}

/** Challenges in this repo whose claim is pr_linked to PR `prNumber`. */
async function challengesHeldByPr(repoId: string, prNumber: number): Promise<Challenge[]> {
  const claims = must(
    await db().from("claims").select("challenge_id").eq("status", "pr_linked").eq("pr_number", prNumber),
    "load PR claims",
  );
  if (claims.length === 0) return [];
  return must(
    await db()
      .from("challenges")
      .select(CHALLENGE_COLUMNS)
      .eq("repo_id", repoId)
      .in(
        "id",
        claims.map((cl) => cl.challenge_id),
      ),
    "load PR challenges",
  );
}

/** The claim holding the one_live_claim slot (rule 9 keeps it to one row). Liveness is judged by the star rules. */
async function loadLiveClaim(challengeId: string): Promise<LiveClaim | null> {
  return maybe(
    await db()
      .from("claims")
      .select("id, challenge_id, member_id, status, expires_at, comment_id, custom_comment, pr_number")
      .eq("challenge_id", challengeId)
      .in("status", LIVE_CLAIM_STATUSES)
      .maybeSingle(),
    "load live claim",
  );
}

const CLOSING_REFS_QUERY = `query ($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      closingIssuesReferences(first: 25) { nodes { number repository { nameWithOwner } } }
    }
  }
}`;

type ClosingRefs = {
  repository: {
    pullRequest: { closingIssuesReferences: { nodes: { number: number; repository: { nameWithOwner: string } }[] } } | null;
  } | null;
};

/**
 * Issues in the PR's own repo that it closes. GraphQL closingIssuesReferences
 * (also sees sidebar links) via the installation; falls back to the shared
 * keyword parser when GraphQL fails or finds nothing (it can lag an edit, and
 * ignores PRs into non-default branches).
 */
async function linkedIssueNumbers(p: PullRequestEvent): Promise<number[]> {
  const fullName = p.repository.full_name;
  try {
    const gh = await installationOctokit(p.installation.id);
    const res = await gh.graphql<ClosingRefs>(CLOSING_REFS_QUERY, { ...splitRepo(fullName), number: p.pull_request.number });
    const numbers = (res.repository?.pullRequest?.closingIssuesReferences.nodes ?? [])
      .filter((n) => n.repository.nameWithOwner.toLowerCase() === fullName.toLowerCase())
      .map((n) => n.number);
    if (numbers.length > 0) return numbers;
  } catch (e) {
    logGithub(`closingIssuesReferences for ${fullName}#${p.pull_request.number}`, e);
  }
  return parseClosingRefs(p.pull_request.body, fullName);
}

function uniqueById(...lists: Challenge[][]): Challenge[] {
  return [...new Map(lists.flat().map((ch) => [ch.id, ch])).values()];
}

// ---------- writes ----------

/** Inserts a star; false when it was already awarded (unique member+challenge+kind). */
async function awardStar(memberId: string, challenge: Challenge, award: { kind: StarKind; track: Track }, earnedAt: Date) {
  const res = await db()
    .from("stars")
    .insert({
      member_id: memberId,
      season_id: challenge.season_id,
      challenge_id: challenge.id,
      kind: award.kind,
      track: award.track,
      earned_at: earnedAt.toISOString(),
      // Streaks count dates in the season's timezone (IST unless the season says otherwise).
      earned_on: localDate(earnedAt, challenge.seasons.timezone),
    });
  if (res.error?.code === PG_UNIQUE_VIOLATION) return false;
  if (res.error) throw new Error(`insert ${award.kind} star: ${res.error.message}`);
  return true;
}

async function upsertPullRequest(
  repoId: string,
  p: PullRequestEvent,
  link: { memberId: string; challengeId: string; claimId: string },
  state: "open" | "merged",
) {
  const pr = p.pull_request;
  must(
    await db()
      .from("pull_requests")
      .upsert(
        {
          repo_id: repoId,
          number: pr.number,
          author_member_id: link.memberId,
          challenge_id: link.challengeId,
          claim_id: link.claimId,
          state,
          opened_at: pr.created_at,
          merged_at: state === "merged" ? pr.merged_at : null,
        },
        { onConflict: "repo_id,number" },
      )
      .select("id"),
    "upsert pull request",
  );
}

// ---------- pull_request.opened | edited | reopened → star 1 ----------

async function onPrLinked(p: PullRequestEvent): Promise<string> {
  const pr = p.pull_request;
  const repo = await loadRepo(p.repository.id);
  if (!repo) return "repo not tracked";
  const memberId = await loadMemberId(pr.user.id);
  if (!memberId) return "author isn't a GitAdvent member";

  const challenges = await challengesByIssue(repo.id, await linkedIssueNumbers(p));
  if (challenges.length === 0) return "no linked challenges";
  // The link appeared when the PR opened, or at this edit/reopen.
  const linkedAt = new Date(p.action === "opened" ? pr.created_at : pr.updated_at);

  const results: string[] = [];
  for (const ch of challenges) {
    const claim = await loadLiveClaim(ch.id);
    if (!claim) {
      results.push(`#${ch.issue_number} unclaimed`);
      continue;
    }
    const decision = evaluatePrLinked({
      challenge: ch,
      claim: { memberId: claim.member_id, status: claim.status, expiresAt: claim.expires_at },
      prAuthorId: memberId,
      linkedAt,
    });
    if (!decision.award) {
      results.push(`#${ch.issue_number} ${decision.reason}`);
      continue;
    }

    const newlyLinked = !(claim.status === "pr_linked" && claim.pr_number === pr.number);
    await upsertPullRequest(repo.id, p, { memberId, challengeId: ch.id, claimId: claim.id }, "open");
    const fresh = await awardStar(memberId, ch, decision.award, linkedAt);
    must(
      await db()
        .from("claims")
        .update({ status: "pr_linked", pr_number: pr.number })
        .eq("id", claim.id)
        .in("status", LIVE_CLAIM_STATUSES)
        .select("id"),
      "link claim",
    );
    must(await db().from("challenges").update({ status: "pr_open" }).eq("id", ch.id).eq("status", "open").select("id"), "mark pr_open");

    if (newlyLinked) {
      await editComment(
        memberId,
        repo.full_name,
        claim.comment_id,
        buildPrLinkedComment({ type: ch.type, prNumber: pr.number, custom: claim.custom_comment }),
      );
      // A no-op hook today (Dev B); merging only happens through /mcp/pr-review (rule 11).
      try {
        await mergePolicy.onPullRequestLinked(
          { id: ch.id, autoMerge: ch.auto_merge, installationId: p.installation.id },
          { repo: repo.full_name, number: pr.number, authorLogin: pr.user.login, headSha: pr.head.sha },
        );
      } catch (e) {
        console.error(`[merge-policy] onPullRequestLinked failed: ${(e as Error).message}`);
      }
    }
    results.push(`#${ch.issue_number} ${fresh ? "pr star" : "pr star already awarded"}`);
  }
  return results.join(", ");
}

// ---------- pull_request.closed (merged) → star 2 ----------

async function onPrMerged(p: PullRequestEvent): Promise<string> {
  const pr = p.pull_request;
  const repo = await loadRepo(p.repository.id);
  if (!repo) return "repo not tracked";
  must(
    await db().from("pull_requests").update({ state: "merged", merged_at: pr.merged_at }).eq("repo_id", repo.id).eq("number", pr.number).select("id"),
    "mark PR merged",
  );
  const memberId = await loadMemberId(pr.user.id);
  if (!memberId) return "author isn't a GitAdvent member";

  // The claims this PR linked, plus whatever it closes now (covers a claim re-pointed at a newer PR).
  const challenges = uniqueById(
    await challengesHeldByPr(repo.id, pr.number),
    await challengesByIssue(repo.id, await linkedIssueNumbers(p)),
  );
  if (challenges.length === 0) return "no linked challenges";
  const mergedAt = new Date(pr.merged_at ?? Date.now());

  const results: string[] = [];
  for (const ch of challenges) {
    const claim = await loadLiveClaim(ch.id);
    if (!claim) {
      results.push(`#${ch.issue_number} unclaimed`);
      continue;
    }
    const decision = evaluatePrMerged({
      challenge: ch,
      claim: { memberId: claim.member_id, status: claim.status, expiresAt: claim.expires_at },
      prAuthorId: memberId,
    });
    if (!decision.award) {
      results.push(`#${ch.issue_number} ${decision.reason}`);
      continue;
    }
    await upsertPullRequest(repo.id, p, { memberId, challengeId: ch.id, claimId: claim.id }, "merged");
    const fresh = await awardStar(memberId, ch, decision.award, mergedAt);
    must(await db().from("challenges").update({ status: "merged" }).eq("id", ch.id).select("id"), "mark merged");
    must(await db().from("claims").update({ status: "done" }).eq("id", claim.id).eq("status", "pr_linked").select("id"), "finish claim");
    results.push(`#${ch.issue_number} ${fresh ? "merge star" : "merge star already awarded"}`);
  }
  return results.join(", ");
}

// ---------- pull_request.closed (not merged) → release, keep the PR star ----------

async function onPrClosed(p: PullRequestEvent): Promise<string> {
  const pr = p.pull_request;
  const repo = await loadRepo(p.repository.id);
  if (!repo) return "repo not tracked";
  must(
    await db().from("pull_requests").update({ state: "closed" }).eq("repo_id", repo.id).eq("number", pr.number).select("id"),
    "mark PR closed",
  );

  // Only claims pinned to this PR; a claim that moved on to a newer PR stays.
  const results: string[] = [];
  for (const ch of await challengesHeldByPr(repo.id, pr.number)) {
    const claim = await loadLiveClaim(ch.id);
    if (claim?.status !== "pr_linked" || claim.pr_number !== pr.number) continue;
    await releaseLiveClaim(claim, repo.full_name);
    results.push(`#${ch.issue_number} released`);
  }
  return results.join(", ") || "no claims held by this PR";
}

// ---------- issues.closed ----------

async function onIssueClosed(p: IssuesEvent): Promise<string> {
  const repo = await loadRepo(p.repository.id);
  if (!repo) return "repo not tracked";
  // Merged stays merged: GitHub may deliver this before or after pull_request.closed.
  const closed = must(
    await db()
      .from("challenges")
      .update({ status: "closed" })
      .eq("repo_id", repo.id)
      .eq("issue_number", p.issue.number)
      .in("status", ["open", "pr_open"])
      .select("id"),
    "close challenge",
  );
  return `${closed.length} challenge(s) closed`;
}

// ---------- installation | installation_repositories → orgs, repos ----------

async function onInstallation(p: InstallationEvent): Promise<string> {
  const { installation } = p;
  const org = must(
    await db()
      .from("orgs")
      .upsert(
        {
          github_org_id: installation.account.id,
          login: installation.account.login,
          installation_id: p.action === "deleted" ? null : installation.id,
        },
        { onConflict: "github_org_id" },
      )
      .select("id")
      .single(),
    "upsert org",
  );

  const added = p.action === "deleted" ? [] : [...(p.repositories ?? []), ...(p.repositories_added ?? [])];
  if (added.length > 0) {
    must(
      await db()
        .from("repos")
        .upsert(
          added.map((r) => ({ org_id: org.id, github_repo_id: r.id, full_name: r.full_name, enabled: true })),
          { onConflict: "github_repo_id" },
        )
        .select("id"),
      "upsert repos",
    );
  }
  const removed = p.action === "deleted" ? (p.repositories ?? []) : (p.repositories_removed ?? []);
  if (removed.length > 0) {
    must(
      await db()
        .from("repos")
        .update({ enabled: false })
        .in(
          "github_repo_id",
          removed.map((r) => r.id),
        )
        .select("id"),
      "disable repos",
    );
  }
  return `org ${installation.account.login}: ${added.length} repo(s) upserted, ${removed.length} disabled`;
}
