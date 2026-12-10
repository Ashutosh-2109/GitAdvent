/**
 * POST /cron/sweep: side effects only (rule 8). Expiry is already derived from
 * expires_at, so a dead 'active' claim is free whether or not this runs. The
 * sweep flips those claims to 'expired' and edits their claim comments, so
 * people reading the issue on GitHub see it's free again.
 * Called by the Vercel schedule in apps/api/vercel.json with
 * `Authorization: Bearer $CRON_SECRET`.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { Context } from "hono";
import { db, env } from "@gitadvent/core";
import { buildExpiredComment, isClaimLive } from "@gitadvent/shared";
import { must } from "../data";
import { fail } from "../http";
import { editComment } from "./claims";

const digest = (s: string) => createHash("sha256").update(s).digest();

function authorized(header: string | undefined) {
  return !!header && timingSafeEqual(digest(header), digest(`Bearer ${env.cronSecret()}`));
}

export async function sweep(c: Context) {
  if (!authorized(c.req.header("authorization"))) fail("unauthenticated", "Missing or wrong cron secret");
  const now = new Date();

  const candidates = must(
    await db().from("claims").select("id, status, expires_at").eq("status", "active").lte("expires_at", now.toISOString()),
    "load stale claims",
  );
  const dead = candidates.filter((cl) => !isClaimLive({ status: cl.status, expiresAt: cl.expires_at }, now)).map((cl) => cl.id);
  if (dead.length === 0) return c.json({ expired: 0 });

  // Conditional on 'active' so a claim renewed or PR-linked meanwhile is left alone,
  // and only rows this run flipped get their comment edited.
  const expired = must(
    await db()
      .from("claims")
      .update({ status: "expired" })
      .in("id", dead)
      .eq("status", "active")
      .select("id, member_id, comment_id, challenges!inner(repos!inner(full_name))"),
    "expire claims",
  );

  // One at a time: GitHub refresh tokens are single-use, and one member can
  // have a daily and a season claim expire in the same run.
  for (const cl of expired) {
    await editComment(cl.member_id, cl.challenges.repos.full_name, cl.comment_id, buildExpiredComment());
  }

  console.log(`[cron] sweep expired ${expired.length} claim(s)`);
  return c.json({ expired: expired.length });
}
