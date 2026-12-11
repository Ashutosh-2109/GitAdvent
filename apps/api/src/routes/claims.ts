/**
 * Member actions: claim, renew, release. The claim comment is posted and
 * edited on GitHub from the member's own account (their stored user token).
 * Rules (limits, windows, renewals, comment text) come from @gitadvent/shared.
 */
import type { Context } from "hono";
import { db, UserTokenMissing, userOctokit } from "@gitadvent/core";
import {
  ClaimRequest,
  ClaimResponse,
  buildClaimComment,
  buildExpiredComment,
  buildReleasedComment,
  canRenew,
  claimBlockReason,
  claimWindow,
  isClaimLive,
  renewedExpiry,
  type ClaimBlock,
} from "@gitadvent/shared";
import { LIVE_CLAIM_STATUSES, PG_UNIQUE_VIOLATION, SEASON_SELECT, isSeasonMember, isUuid, loadChallengeView, maybe, must, toSeason } from "../data";
import { fail, type AuthEnv } from "../http";

const BLOCK_MESSAGE: Record<ClaimBlock, string> = {
  not_unlocked: "This challenge hasn't unlocked yet",
  not_claimable: "This challenge can't be claimed right now",
  already_claimed: "Someone else already claimed this issue",
  claim_limit: "You already hold a live claim of this type. Release it first",
};

export function splitRepo(fullName: string) {
  const [owner, repo] = fullName.split("/") as [string, string];
  return { owner, repo };
}

/** Logs a GitHub failure without the request (it carries the token). */
export function logGithub(what: string, e: unknown) {
  const err = e as { status?: number; message?: string };
  console.error(`[github] ${what} failed: ${err.status ?? ""} ${err.message ?? String(e)}`);
}

async function memberOctokit(memberId: string) {
  try {
    return await userOctokit(memberId);
  } catch (e) {
    if (e instanceof UserTokenMissing) fail("unauthenticated", "Your GitHub sign-in expired, sign in again");
    throw e;
  }
}

/** Edits a claim comment as its author. Best effort: the DB is the source of truth. */
export async function editComment(memberId: string, fullName: string, commentId: number | null, body: string) {
  if (!commentId) return;
  try {
    const gh = await userOctokit(memberId);
    await gh.request("PATCH /repos/{owner}/{repo}/issues/comments/{comment_id}", {
      ...splitRepo(fullName),
      comment_id: commentId,
      body,
    });
  } catch (e) {
    logGithub(`edit comment ${commentId}`, e);
  }
}

/**
 * 'active' claims past expires_at are already dead (rule 8) but still hold the
 * one_live_claim slot until something flips them. Flip them before a new
 * claim, and edit their comments as /cron/sweep would.
 */
async function expireStaleClaims(challengeId: string, fullName: string, now: Date) {
  const stale = must(
    await db()
      .from("claims")
      .update({ status: "expired" })
      .eq("challenge_id", challengeId)
      .eq("status", "active")
      .lte("expires_at", now.toISOString())
      .select("member_id, comment_id"),
    "expire stale claims",
  );
  await Promise.all(stale.map((s) => editComment(s.member_id, fullName, s.comment_id, buildExpiredComment())));
}

// ---------- POST /challenges/:id/claim ----------

export async function claim(c: Context<AuthEnv>) {
  const { memberId } = c.get("session");
  const challengeId = c.req.param("id");
  if (!isUuid(challengeId)) fail("not_found", "Challenge not found");
  const now = new Date();
  const body = ClaimRequest.safeParse((await c.req.json().catch(() => null)) ?? {});
  if (!body.success) fail("validation", body.error.issues[0]?.message ?? "Invalid claim request");
  const custom = body.data.comment || null;

  const row = maybe(
    await db()
      .from("challenges")
      .select(`*, repos!inner(full_name), seasons!inner(${SEASON_SELECT})`)
      .eq("id", challengeId)
      .maybeSingle(),
    "load challenge",
  );
  if (!row) fail("not_found", "Challenge not found");
  const season = toSeason(row.seasons);
  if (season.status !== "active") fail("not_claimable", "This season isn't running");
  if (!(await isSeasonMember(season.id, memberId))) {
    fail("not_a_member", "Join this season's leaderboard with its invite code before claiming");
  }
  const fullName = row.repos.full_name;

  const challengeClaims = must(
    await db().from("claims").select("status, expires_at").eq("challenge_id", challengeId).in("status", LIVE_CLAIM_STATUSES),
    "load challenge claims",
  );
  const liveClaim = challengeClaims
    .map((cl) => ({ status: cl.status, expiresAt: cl.expires_at }))
    .find((cl) => isClaimLive(cl, now));

  const mine = must(
    await db()
      .from("claims")
      .select("status, expires_at, challenges!inner(type)")
      .eq("member_id", memberId)
      .in("status", LIVE_CLAIM_STATUSES),
    "load my claims",
  );
  const memberLiveClaims = mine
    .filter((cl) => isClaimLive({ status: cl.status, expiresAt: cl.expires_at }, now))
    .map((cl) => ({ type: cl.challenges.type }));

  const block = claimBlockReason({
    challenge: { type: row.type, status: row.status, unlockAt: row.unlock_at, claim: liveClaim ?? null },
    memberLiveClaims,
    now,
  });
  if (block) fail(block, BLOCK_MESSAGE[block]);

  const gh = await memberOctokit(memberId);
  await expireStaleClaims(challengeId, fullName, now);

  const window = claimWindow(
    { type: row.type, difficulty: row.difficulty, claimDurationMinutes: row.claim_duration_minutes, maxClaimDays: row.max_claim_days },
    season.defaults,
    now,
  );
  const inserted = await db()
    .from("claims")
    .insert({
      challenge_id: challengeId,
      member_id: memberId,
      status: "active",
      claimed_at: now.toISOString(),
      last_renewed_at: now.toISOString(),
      expires_at: window.expiresAt.toISOString(),
      max_expires_at: window.maxExpiresAt?.toISOString() ?? null,
      custom_comment: custom,
    })
    .select("id")
    .single();
  // The one_live_claim partial unique index is the real double-claim guard (rule 9).
  if (inserted.error?.code === PG_UNIQUE_VIOLATION) fail("already_claimed", BLOCK_MESSAGE.already_claimed);
  const claimId = must(inserted, "insert claim").id;

  // Post the lock comment as the member. If GitHub refuses, undo the claim.
  let commentId: number;
  try {
    const { data } = await gh.request("POST /repos/{owner}/{repo}/issues/{issue_number}/comments", {
      ...splitRepo(fullName),
      issue_number: row.issue_number,
      body: buildClaimComment({ type: row.type, expiresAt: window.expiresAt, timezone: season.timezone, custom }),
    });
    commentId = Number(data.id);
  } catch (e) {
    await db().from("claims").delete().eq("id", claimId);
    logGithub(`claim comment on ${fullName}#${row.issue_number}`, e);
    fail("github_error", "GitHub didn't accept the claim comment, so the claim was undone. Try again");
  }
  must(await db().from("claims").update({ comment_id: commentId }).eq("id", claimId).select("id").single(), "save comment id");

  return c.json(ClaimResponse.parse({ challenge: await loadChallengeView(challengeId, now) }));
}

// ---------- shared loader for renew / release ----------

async function loadOwnClaim(c: Context<AuthEnv>) {
  const { memberId } = c.get("session");
  const claimId = c.req.param("id");
  if (!isUuid(claimId)) fail("not_found", "Claim not found");
  const row = maybe(
    await db()
      .from("claims")
      .select(`*, challenges!inner(id, type, status, issue_number, repos!inner(full_name), seasons!inner(${SEASON_SELECT}))`)
      .eq("id", claimId)
      .maybeSingle(),
    "load claim",
  );
  if (!row) fail("not_found", "Claim not found");
  if (row.member_id !== memberId) fail("forbidden", "That's someone else's claim");
  return { claim: row, challenge: row.challenges, season: toSeason(row.challenges.seasons), memberId };
}

// ---------- POST /claims/:id/renew ----------

export async function renew(c: Context<AuthEnv>) {
  const now = new Date();
  const { claim, challenge, season, memberId } = await loadOwnClaim(c);

  const renewable = canRenew(challenge, { memberId: claim.member_id, status: claim.status, expiresAt: claim.expires_at }, memberId, now);
  if (!renewable || !claim.max_expires_at) fail("not_renewable", "Only a live season-issue claim can be renewed");

  const expiresAt = renewedExpiry(new Date(claim.max_expires_at), season.defaults, now);
  must(
    await db()
      .from("claims")
      .update({ expires_at: expiresAt.toISOString(), last_renewed_at: now.toISOString() })
      .eq("id", claim.id)
      .eq("status", "active")
      .select("id")
      .single(),
    "renew claim",
  );
  await editComment(
    memberId,
    challenge.repos.full_name,
    claim.comment_id,
    buildClaimComment({ type: challenge.type, expiresAt, timezone: season.timezone, custom: claim.custom_comment }),
  );

  return c.json(ClaimResponse.parse({ challenge: await loadChallengeView(challenge.id, now) }));
}

// ---------- POST /claims/:id/release ----------

/**
 * Frees a live claim, reopens its challenge if a PR was holding it, and edits
 * the claim comment as its author. Also used when a linked PR closes unmerged.
 */
export async function releaseLiveClaim(
  claim: { id: string; challenge_id: string; member_id: string; comment_id: number | null },
  fullName: string,
) {
  must(
    await db().from("claims").update({ status: "released" }).eq("id", claim.id).in("status", LIVE_CLAIM_STATUSES).select("id"),
    "release claim",
  );
  must(
    await db().from("challenges").update({ status: "open" }).eq("id", claim.challenge_id).eq("status", "pr_open").select("id"),
    "reopen challenge",
  );
  await editComment(claim.member_id, fullName, claim.comment_id, buildReleasedComment());
}

export async function release(c: Context<AuthEnv>) {
  const now = new Date();
  const { claim, challenge } = await loadOwnClaim(c);
  const fullName = challenge.repos.full_name;

  // Idempotent: releasing a claim that's already over just returns the current state.
  if (isClaimLive({ status: claim.status, expiresAt: claim.expires_at }, now)) {
    await releaseLiveClaim(claim, fullName);
  } else if (claim.status === "active") {
    await expireStaleClaims(challenge.id, fullName, now);
  }

  return c.json(ClaimResponse.parse({ challenge: await loadChallengeView(challenge.id, now) }));
}
