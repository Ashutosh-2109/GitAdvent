/**
 * Challenge scheduling, updating, cancellation, and conflict detection
 * (schedule_issue, bulk_schedule_issues, get_scheduled_issues, update_schedule,
 * remove_scheduled_issue, reschedule_conflicts) plus shared core exports used
 * by apps/api.
 */
import {
  ChallengePatch,
  ScheduleItem,
  addDays,
  daysBetween,
  isClaimLive,
  isUnlocked,
  localDate,
  unlockAtForDay,
  type ChallengeStatus,
  type ChallengeType,
  type ClaimStatus,
  type Difficulty,
} from "@gitadvent/shared";
import { db } from "../db";
import { SchedulingError } from "./errors";
import {
  assertOrgOwner,
  checkIssueStatus,
  ensureRepoInDb,
  getInstallationClient,
  mapGithubError,
  normalizeRepoName,
  type OrgContext,
} from "./github";
import { requireOrgSeason, seasonClockFromRow } from "./seasons";

export type ScheduleIssueInput = {
  season_id: string;
  owner?: string;
  repo: string;
  issue_number: number;
  type?: ChallengeType;
  difficulty?: Difficulty | null;
  day_number?: number | null;
  unlock_at?: string;
  claim_duration_minutes?: number;
  max_claim_days?: number;
  auto_merge?: boolean;
  summary?: string;
  classification_reason?: string;
  idempotency_key?: string;
};

function computeUnlockAndDay(
  season: Awaited<ReturnType<typeof requireOrgSeason>>,
  type: ChallengeType,
  dayNumberInput: number | null | undefined,
  unlockAtInput: string | undefined,
): { dayNumber: number | null; unlockAt: string; warnings: string[] } {
  const clock = seasonClockFromRow(season);
  const warnings: string[] = [];

  if (type === "season") {
    if (dayNumberInput !== undefined && dayNumberInput !== null) {
      throw new SchedulingError("VALIDATION_ERROR", "Season challenges cannot have a day_number");
    }
    const unlockAt = unlockAtInput ? new Date(unlockAtInput).toISOString() : unlockAtForDay(clock, 1).toISOString();
    return { dayNumber: null, unlockAt, warnings };
  }

  let dayNumber = dayNumberInput ?? null;
  if (dayNumber === null && unlockAtInput) {
    const d = new Date(unlockAtInput);
    if (Number.isNaN(d.getTime())) {
      throw new SchedulingError("VALIDATION_ERROR", `Invalid unlock_at timestamp: ${unlockAtInput}`);
    }
    const derived = daysBetween(season.starts_on, localDate(d, season.timezone)) + 1;
    if (derived < 1 || derived > season.length_days) {
      throw new SchedulingError(
        "VALIDATION_ERROR",
        `unlock_at (${unlockAtInput}) falls on day ${derived}, outside season bounds 1..${season.length_days}`,
      );
    }
    dayNumber = derived;
  }

  if (dayNumber === null) {
    throw new SchedulingError("VALIDATION_ERROR", "Daily challenges require day_number (1..length_days) or unlock_at within the season");
  }
  if (dayNumber < 1 || dayNumber > season.length_days) {
    throw new SchedulingError("VALIDATION_ERROR", `day_number ${dayNumber} is outside season bounds 1..${season.length_days}`);
  }

  const unlockAt = unlockAtInput ? new Date(unlockAtInput).toISOString() : unlockAtForDay(clock, dayNumber).toISOString();
  const seasonEndAt = unlockAtForDay(clock, season.length_days).getTime() + 86_400_000;
  const seasonStartAt = unlockAtForDay(clock, 1).getTime() - 86_400_000;
  const ts = Date.parse(unlockAt);
  if (ts < seasonStartAt || ts > seasonEndAt) {
    warnings.push(`unlock_at (${unlockAt}) is outside normal season window ${season.starts_on}..${addDays(season.starts_on, season.length_days - 1)}`);
  }

  return { dayNumber, unlockAt, warnings };
}

async function fetchOpenIssueForScheduling(org: OrgContext, owner: string, repoName: string, issueNumber: number) {
  const octokit = await getInstallationClient(org);
  try {
    const res = await octokit.request("GET /repos/{owner}/{repo}/issues/{issue_number}", {
      owner,
      repo: repoName,
      issue_number: issueNumber,
    });
    if ("pull_request" in res.data && res.data.pull_request) {
      throw new SchedulingError("VALIDATION_ERROR", `${owner}/${repoName}#${issueNumber} is a pull request, not an issue`);
    }
    if (res.data.state !== "open") {
      throw new SchedulingError("ISSUE_CLOSED", `${owner}/${repoName}#${issueNumber} is ${res.data.state} on GitHub`);
    }
    return {
      node_id: res.data.node_id,
      title: res.data.title,
      url: res.data.html_url,
    };
  } catch (err) {
    throw mapGithubError(err, `Failed to verify ${owner}/${repoName}#${issueNumber}`);
  }
}

export async function getScheduledIssues(
  orgId: string,
  input: {
    season_id: string;
    difficulty?: Difficulty;
    status?: ChallengeStatus;
    type?: ChallengeType;
    day_from?: number;
    day_to?: number;
    include_hidden?: boolean;
  },
) {
  const season = await requireOrgSeason(orgId, input.season_id);
  const now = new Date();
  const includeHidden = input.include_hidden ?? true;

  let query = db()
    .from("challenges")
    .select(
      "id, season_id, repo_id, issue_number, title, url, type, difficulty, day_number, unlock_at, claim_duration_minutes, max_claim_days, auto_merge, status, source, agent_rationale, repos!inner(full_name)",
    )
    .eq("season_id", season.id)
    .order("day_number", { ascending: true, nullsFirst: false })
    .order("unlock_at", { ascending: true });

  if (input.difficulty) query = query.eq("difficulty", input.difficulty);
  if (input.status) query = query.eq("status", input.status);
  if (input.type) query = query.eq("type", input.type);
  if (input.day_from !== undefined) query = query.gte("day_number", input.day_from);
  if (input.day_to !== undefined) query = query.lte("day_number", input.day_to);
  if (!includeHidden) query = query.lte("unlock_at", now.toISOString());

  const { data, error } = await query;
  if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to list scheduled issues: ${error.message}`);

  return {
    season_id: season.id,
    season_name: season.name,
    count: data?.length ?? 0,
    challenges: (data ?? []).map((ch) => {
      const repoObj = ch.repos as unknown as { full_name: string };
      return {
        schedule_id: ch.id,
        repo: repoObj.full_name,
        issue_number: ch.issue_number,
        title: ch.title,
        url: ch.url,
        type: ch.type,
        difficulty: ch.difficulty,
        day_number: ch.day_number,
        unlock_at: ch.unlock_at,
        published: isUnlocked({ unlockAt: ch.unlock_at }, now),
        claim_duration_minutes: ch.claim_duration_minutes,
        max_claim_days: ch.max_claim_days,
        auto_merge: ch.auto_merge,
        status: ch.status,
        source: ch.source,
        agent_rationale: ch.agent_rationale,
      };
    }),
  };
}

export async function scheduleIssue(
  org: OrgContext,
  input: ScheduleIssueInput,
  source: "agent" | "maintainer" = "agent",
  options: { dryRun?: boolean } = {},
) {
  const owner = assertOrgOwner(org, input.owner);
  const repoName = normalizeRepoName(owner, input.repo);
  const fullName = `${owner}/${repoName}`;
  const type: ChallengeType = input.type ?? "daily";

  const season = await requireOrgSeason(org.id, input.season_id);
  const { dayNumber, unlockAt, warnings } = computeUnlockAndDay(season, type, input.day_number, input.unlock_at);

  const parsed = ScheduleItem.safeParse({
    repo: fullName,
    issueNumber: input.issue_number,
    type,
    difficulty: type === "season" ? null : (input.difficulty ?? null),
    dayNumber,
    unlockAt,
    ...(input.claim_duration_minutes !== undefined ? { claimDurationMinutes: input.claim_duration_minutes } : {}),
    ...(input.max_claim_days !== undefined ? { maxClaimDays: input.max_claim_days } : {}),
    autoMerge: input.auto_merge ?? false,
    ...(input.classification_reason ?? input.summary ? { rationale: input.classification_reason ?? input.summary } : {}),
  });

  if (!parsed.success) {
    throw new SchedulingError("VALIDATION_ERROR", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }

  const ghIssue = await fetchOpenIssueForScheduling(org, owner, repoName, input.issue_number);
  const repoRow = await ensureRepoInDb(org, owner, repoName);

  const client = db();
  const { data: dup } = await client
    .from("challenges")
    .select("id, status, unlock_at")
    .eq("season_id", season.id)
    .eq("repo_id", repoRow.id)
    .eq("issue_number", input.issue_number)
    .maybeSingle();

  if (dup) {
    throw new SchedulingError(
      "DUPLICATE_SCHEDULE",
      `${fullName}#${input.issue_number} is already scheduled in season ${season.id} (schedule_id: ${dup.id})`,
      { schedule_id: dup.id },
    );
  }

  if (type === "daily" && dayNumber !== null && parsed.data.difficulty) {
    const { data: slotDup } = await client
      .from("challenges")
      .select("id, issue_number")
      .eq("season_id", season.id)
      .eq("day_number", dayNumber)
      .eq("difficulty", parsed.data.difficulty)
      .maybeSingle();
    if (slotDup) {
      warnings.push(`Day ${dayNumber} (${parsed.data.difficulty}) already has a scheduled challenge (${slotDup.id})`);
    }
  }

  if (options.dryRun) {
    return {
      dry_run: true,
      schedule_id: null,
      issue_ref: `${fullName}#${input.issue_number}`,
      title: ghIssue.title,
      type,
      difficulty: parsed.data.difficulty ?? null,
      day_number: dayNumber,
      unlock_at: unlockAt,
      status: "validated_preview",
      validation_warnings: warnings,
    };
  }

  const rationale = [input.classification_reason, input.summary].filter(Boolean).join("\n\n") || null;

  const { data: inserted, error: insErr } = await client
    .from("challenges")
    .insert({
      season_id: season.id,
      repo_id: repoRow.id,
      issue_number: input.issue_number,
      issue_node_id: ghIssue.node_id,
      title: ghIssue.title,
      url: ghIssue.url,
      type,
      difficulty: parsed.data.difficulty ?? null,
      day_number: dayNumber,
      unlock_at: unlockAt,
      claim_duration_minutes: parsed.data.claimDurationMinutes ?? null,
      max_claim_days: parsed.data.maxClaimDays ?? null,
      auto_merge: parsed.data.autoMerge,
      status: "open",
      source,
      agent_rationale: rationale,
    })
    .select("id, status, unlock_at, difficulty, day_number, type")
    .single();

  if (insErr) {
    if (insErr.code === "23505") {
      throw new SchedulingError("DUPLICATE_SCHEDULE", `${fullName}#${input.issue_number} is already scheduled in this season`);
    }
    throw new SchedulingError("INTERNAL_ERROR", `Failed to schedule issue: ${insErr.message}`);
  }

  return {
    dry_run: false,
    schedule_id: inserted.id,
    issue_ref: `${fullName}#${input.issue_number}`,
    title: ghIssue.title,
    type: inserted.type,
    difficulty: inserted.difficulty,
    day_number: inserted.day_number,
    unlock_at: inserted.unlock_at,
    status: inserted.status,
    validation_warnings: warnings,
  };
}

export async function bulkScheduleIssues(
  org: OrgContext,
  input: {
    season_id: string;
    items: Array<Omit<ScheduleIssueInput, "season_id">>;
    dry_run?: boolean;
    idempotency_key?: string;
  },
  source: "agent" | "maintainer" = "agent",
) {
  const dryRun = input.dry_run ?? true;
  await requireOrgSeason(org.id, input.season_id);

  const seenRefs = new Set<string>();
  const results: Array<{
    index: number;
    issue_ref: string;
    ok: boolean;
    schedule_id?: string | null;
    error_code?: string;
    message?: string;
    warnings?: string[];
  }> = [];

  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i]!;
    const owner = item.owner ?? org.login;
    const repo = item.repo.includes("/") ? item.repo : `${owner}/${item.repo}`;
    const ref = `${repo.toLowerCase()}#${item.issue_number}`;

    if (seenRefs.has(ref)) {
      results.push({
        index: i,
        issue_ref: `${repo}#${item.issue_number}`,
        ok: false,
        error_code: "DUPLICATE_SCHEDULE",
        message: "Duplicate issue in batch",
      });
      continue;
    }
    seenRefs.add(ref);

    try {
      const res = await scheduleIssue(org, { ...item, season_id: input.season_id }, source, { dryRun });
      results.push({
        index: i,
        issue_ref: res.issue_ref,
        ok: true,
        schedule_id: res.schedule_id,
        warnings: res.validation_warnings,
      });
    } catch (err) {
      const se = err instanceof SchedulingError ? err : new SchedulingError("INTERNAL_ERROR", (err as Error).message);
      results.push({
        index: i,
        issue_ref: `${repo}#${item.issue_number}`,
        ok: false,
        error_code: se.code,
        message: se.message,
      });
    }
  }

  const succeeded = results.filter((r) => r.ok).length;
  return {
    season_id: input.season_id,
    committed: !dryRun,
    dry_run: dryRun,
    total: results.length,
    succeeded,
    failed: results.length - succeeded,
    results,
  };
}

export async function updateSchedule(
  orgId: string,
  input: {
    schedule_id: string;
    type?: ChallengeType;
    difficulty?: Difficulty | null;
    day_number?: number | null;
    unlock_at?: string;
    claim_duration_minutes?: number | null;
    max_claim_days?: number | null;
    auto_merge?: boolean;
    summary?: string;
    reason?: string;
  },
) {
  const client = db();
  const { data: existing, error: fetchErr } = await client
    .from("challenges")
    .select("*, seasons!inner(*)")
    .eq("id", input.schedule_id)
    .eq("seasons.org_id", orgId)
    .maybeSingle();

  if (fetchErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to load schedule: ${fetchErr.message}`);
  if (!existing) throw new SchedulingError("NOT_FOUND", `Schedule "${input.schedule_id}" not found`);

  const parsed = ChallengePatch.safeParse({
    ...(input.type !== undefined ? { type: input.type } : {}),
    ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
    ...(input.day_number !== undefined ? { dayNumber: input.day_number } : {}),
    ...(input.unlock_at !== undefined ? { unlockAt: input.unlock_at } : {}),
    ...(input.claim_duration_minutes !== undefined ? { claimDurationMinutes: input.claim_duration_minutes } : {}),
    ...(input.max_claim_days !== undefined ? { maxClaimDays: input.max_claim_days } : {}),
    ...(input.auto_merge !== undefined ? { autoMerge: input.auto_merge } : {}),
  });

  if (!parsed.success) {
    throw new SchedulingError("VALIDATION_ERROR", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }

  const season = existing.seasons as unknown as Awaited<ReturnType<typeof requireOrgSeason>>;
  const nextType = parsed.data.type ?? (existing.type as ChallengeType);
  const nextDay = parsed.data.dayNumber !== undefined ? parsed.data.dayNumber : existing.day_number;
  const nextDifficulty = parsed.data.difficulty !== undefined ? parsed.data.difficulty : existing.difficulty;

  if (nextType === "daily" && (!nextDay || !nextDifficulty)) {
    throw new SchedulingError("VALIDATION_ERROR", "Daily challenges require both difficulty and day_number");
  }
  if (nextType === "season" && nextDay !== null) {
    throw new SchedulingError("VALIDATION_ERROR", "Season challenges cannot have a day_number");
  }

  let nextUnlockAt = parsed.data.unlockAt ?? existing.unlock_at;
  if (parsed.data.dayNumber !== undefined && parsed.data.dayNumber !== null && parsed.data.unlockAt === undefined) {
    if (parsed.data.dayNumber < 1 || parsed.data.dayNumber > season.length_days) {
      throw new SchedulingError("VALIDATION_ERROR", `day_number ${parsed.data.dayNumber} exceeds season length ${season.length_days}`);
    }
    nextUnlockAt = unlockAtForDay(seasonClockFromRow(season), parsed.data.dayNumber).toISOString();
  }

  const updatePayload = {
    type: nextType,
    difficulty: nextDifficulty,
    day_number: nextDay,
    unlock_at: nextUnlockAt,
    ...(parsed.data.claimDurationMinutes !== undefined ? { claim_duration_minutes: parsed.data.claimDurationMinutes } : {}),
    ...(parsed.data.maxClaimDays !== undefined ? { max_claim_days: parsed.data.maxClaimDays } : {}),
    ...(parsed.data.autoMerge !== undefined ? { auto_merge: parsed.data.autoMerge } : {}),
    ...(input.summary !== undefined ? { agent_rationale: input.summary } : {}),
  };

  const { data: updated, error: updErr } = await client
    .from("challenges")
    .update(updatePayload)
    .eq("id", existing.id)
    .select("*")
    .single();

  if (updErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to update schedule: ${updErr.message}`);

  const changedFields: string[] = [];
  if (updated.type !== existing.type) changedFields.push("type");
  if (updated.difficulty !== existing.difficulty) changedFields.push("difficulty");
  if (updated.day_number !== existing.day_number) changedFields.push("day_number");
  if (updated.unlock_at !== existing.unlock_at) changedFields.push("unlock_at");
  if (updated.claim_duration_minutes !== existing.claim_duration_minutes) changedFields.push("claim_duration_minutes");
  if (updated.max_claim_days !== existing.max_claim_days) changedFields.push("max_claim_days");
  if (updated.auto_merge !== existing.auto_merge) changedFields.push("auto_merge");
  if (updated.agent_rationale !== existing.agent_rationale) changedFields.push("agent_rationale");

  return {
    schedule_id: updated.id,
    changed_fields: changedFields,
    reason: input.reason ?? null,
    schedule: updated,
  };
}

export async function removeScheduledIssue(
  orgId: string,
  input: { schedule_id: string; reason?: string; dry_run?: boolean },
) {
  const client = db();
  const now = new Date();
  const { data: existing, error: fetchErr } = await client
    .from("challenges")
    .select("id, season_id, issue_number, status, unlock_at, seasons!inner(org_id)")
    .eq("id", input.schedule_id)
    .eq("seasons.org_id", orgId)
    .maybeSingle();

  if (fetchErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to load schedule: ${fetchErr.message}`);
  if (!existing) throw new SchedulingError("NOT_FOUND", `Schedule "${input.schedule_id}" not found`);

  const [claimsRes, starsRes] = await Promise.all([
    client.from("claims").select("id, status, expires_at").eq("challenge_id", existing.id),
    client.from("stars").select("id").eq("challenge_id", existing.id).limit(1),
  ]);

  if (claimsRes.error) throw new SchedulingError("INTERNAL_ERROR", claimsRes.error.message);
  if (starsRes.error) throw new SchedulingError("INTERNAL_ERROR", starsRes.error.message);

  const hasLiveClaim = (claimsRes.data ?? []).some((cl) =>
    isClaimLive({ status: cl.status as ClaimStatus, expiresAt: cl.expires_at }, now),
  );
  if (hasLiveClaim) {
    throw new SchedulingError("CONFLICT", `Schedule "${existing.id}" currently has a live claim and cannot be removed`);
  }
  if ((starsRes.data?.length ?? 0) > 0) {
    throw new SchedulingError("CONFLICT", `Schedule "${existing.id}" already has awarded stars and cannot be removed`);
  }

  const published = isUnlocked({ unlockAt: existing.unlock_at }, now);
  const dryRun = input.dry_run ?? false;

  if (dryRun) {
    return {
      schedule_id: existing.id,
      previous_status: existing.status,
      new_status: published ? "closed" : "removed",
      dry_run: true,
      reason: input.reason ?? null,
      note: published ? "Challenge is already unlocked; removal will cancel it (status=closed) to preserve history." : "Unpublished challenge will be deleted.",
    };
  }

  if (published) {
    const { error: cancelErr } = await client.from("challenges").update({ status: "closed" }).eq("id", existing.id);
    if (cancelErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to cancel published schedule: ${cancelErr.message}`);
    return {
      schedule_id: existing.id,
      previous_status: existing.status,
      new_status: "closed",
      dry_run: false,
      reason: input.reason ?? null,
    };
  }

  const { error: delErr } = await client.from("challenges").delete().eq("id", existing.id);
  if (delErr) throw new SchedulingError("INTERNAL_ERROR", `Failed to remove schedule: ${delErr.message}`);

  return {
    schedule_id: existing.id,
    previous_status: existing.status,
    new_status: "removed",
    dry_run: false,
    reason: input.reason ?? null,
  };
}

export async function rescheduleConflicts(
  org: OrgContext,
  input: {
    season_id: string;
    conflict_ids?: string[];
    strategy?: "suggest_only" | "apply";
    dry_run?: boolean;
    check_github?: boolean;
  },
) {
  const season = await requireOrgSeason(org.id, input.season_id);
  const strategy = input.strategy ?? "suggest_only";
  const dryRun = input.dry_run ?? true;
  const now = new Date();
  const client = db();

  const { data: rows, error } = await client
    .from("challenges")
    .select("id, issue_number, title, type, difficulty, day_number, unlock_at, status, repos!inner(full_name)")
    .eq("season_id", season.id)
    .order("day_number", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });

  if (error) throw new SchedulingError("INTERNAL_ERROR", `Failed to inspect season schedules: ${error.message}`);

  const occupiedSlots = new Set<string>();
  const conflicts: Array<{
    conflict_id: string;
    schedule_id: string;
    issue_ref: string;
    kind: "duplicate_slot" | "out_of_range_day" | "closed_challenge" | "closed_on_github";
    detail: string;
    suggested_day_number: number | null;
    suggested_action: string;
  }> = [];

  for (const ch of rows ?? []) {
    if (ch.type === "daily" && ch.day_number && ch.difficulty) {
      const slot = `${ch.day_number}:${ch.difficulty}`;
      if (occupiedSlots.has(slot)) {
        conflicts.push({
          conflict_id: `slot:${ch.id}`,
          schedule_id: ch.id,
          issue_ref: `${(ch.repos as unknown as { full_name: string }).full_name}#${ch.issue_number}`,
          kind: "duplicate_slot",
          detail: `Day ${ch.day_number} already has another ${ch.difficulty} challenge`,
          suggested_day_number: null,
          suggested_action: "Move to next free day for this difficulty",
        });
      } else {
        occupiedSlots.add(slot);
      }
    }
    if (ch.type === "daily" && ch.day_number && (ch.day_number < 1 || ch.day_number > season.length_days)) {
      conflicts.push({
        conflict_id: `range:${ch.id}`,
        schedule_id: ch.id,
        issue_ref: `${(ch.repos as unknown as { full_name: string }).full_name}#${ch.issue_number}`,
        kind: "out_of_range_day",
        detail: `day_number ${ch.day_number} is outside 1..${season.length_days}`,
        suggested_day_number: null,
        suggested_action: "Move within season bounds or unschedule",
      });
    }
    if (ch.status === "closed" && !isUnlocked({ unlockAt: ch.unlock_at }, now)) {
      conflicts.push({
        conflict_id: `closed:${ch.id}`,
        schedule_id: ch.id,
        issue_ref: `${(ch.repos as unknown as { full_name: string }).full_name}#${ch.issue_number}`,
        kind: "closed_challenge",
        detail: "Scheduled future challenge is marked closed",
        suggested_day_number: null,
        suggested_action: "Remove or replace with an open issue",
      });
    }
  }

  if (input.check_github) {
    for (const ch of rows ?? []) {
      const repoFull = (ch.repos as unknown as { full_name: string }).full_name;
      if (ch.status === "open") {
        const gh = await checkIssueStatus(org, { repo: repoFull, issue_number: ch.issue_number, season_id: season.id });
        if (gh.github_state !== "open") {
          conflicts.push({
            conflict_id: `gh-closed:${ch.id}`,
            schedule_id: ch.id,
            issue_ref: `${repoFull}#${ch.issue_number}`,
            kind: "closed_on_github",
            detail: `GitHub issue is ${gh.github_state} while challenge status is open`,
            suggested_day_number: null,
            suggested_action: "Cancel challenge and schedule a replacement",
          });
        }
      }
    }
  }

  const findFreeDay = (difficulty: Difficulty): number | null => {
    for (let d = 1; d <= season.length_days; d++) {
      const slot = `${d}:${difficulty}`;
      if (!occupiedSlots.has(slot)) {
        occupiedSlots.add(slot);
        return d;
      }
    }
    return null;
  };

  for (const c of conflicts) {
    const ch = (rows ?? []).find((r) => r.id === c.schedule_id);
    if (ch && (c.kind === "duplicate_slot" || c.kind === "out_of_range_day") && ch.difficulty) {
      const free = findFreeDay(ch.difficulty as Difficulty);
      c.suggested_day_number = free;
      c.suggested_action = free ? `Reschedule to day ${free}` : "No free slot left in this difficulty; unschedule or move to season track";
    }
  }

  const filtered = input.conflict_ids?.length
    ? conflicts.filter((c) => input.conflict_ids!.includes(c.conflict_id) || input.conflict_ids!.includes(c.schedule_id))
    : conflicts;

  let appliedCount = 0;
  if (strategy === "apply" && !dryRun) {
    for (const c of filtered) {
      const ch = (rows ?? []).find((r) => r.id === c.schedule_id);
      if (!ch || isUnlocked({ unlockAt: ch.unlock_at }, now)) continue;
      if (c.suggested_day_number !== null) {
        await updateSchedule(org.id, {
          schedule_id: c.schedule_id,
          day_number: c.suggested_day_number,
          reason: `Auto-resolved ${c.kind}`,
        });
        appliedCount++;
      }
    }
  }

  return {
    season_id: season.id,
    strategy,
    dry_run: dryRun,
    conflicts_found: filtered.length,
    applied_changes: appliedCount,
    conflicts: filtered,
  };
}

// ---------- Existing shared core exports (for apps/api Manage tab compatibility) ----------

export type CandidateIssue = {
  repo: string;
  number: number;
  title: string;
  labels: string[];
  bodyExcerpt: string;
  comments: number;
  createdAt: string;
};

/** Open issues in the org's enabled repos that aren't scheduled in this season. */
export async function listCandidateIssues(
  orgId: string,
  seasonId: string,
  opts?: { repo?: string; label?: string },
): Promise<CandidateIssue[]> {
  const client = db();
  const { data: org, error: orgErr } = await client
    .from("orgs")
    .select("id, login, github_org_id, installation_id")
    .eq("id", orgId)
    .maybeSingle();
  if (orgErr || !org) throw new SchedulingError("NOT_FOUND", `Organization ${orgId} not found`);

  const orgCtx: OrgContext = {
    id: org.id,
    login: org.login,
    githubOrgId: org.github_org_id,
    installationId: org.installation_id,
  };

  let repoQuery = client.from("repos").select("id, full_name").eq("org_id", orgId).eq("enabled", true);
  if (opts?.repo) repoQuery = repoQuery.ilike("full_name", opts.repo.includes("/") ? opts.repo : `${org.login}/${opts.repo}`);
  const [{ data: repos }, { data: scheduled }] = await Promise.all([
    repoQuery,
    client.from("challenges").select("repo_id, issue_number").eq("season_id", seasonId),
  ]);

  const scheduledSet = new Set((scheduled ?? []).map((s) => `${s.repo_id}:${s.issue_number}`));
  const octokit = await getInstallationClient(orgCtx);
  const out: CandidateIssue[] = [];

  for (const r of repos ?? []) {
    const [owner, repo] = r.full_name.split("/");
    if (!owner || !repo) continue;
    const res = await octokit.request("GET /repos/{owner}/{repo}/issues", {
      owner,
      repo,
      state: "open",
      ...(opts?.label ? { labels: opts.label } : {}),
      per_page: 50,
    });
    for (const item of res.data) {
      if ("pull_request" in item && item.pull_request) continue;
      if (scheduledSet.has(`${r.id}:${item.number}`)) continue;
      const body = (item.body ?? "").replace(/\s+/g, " ").trim();
      out.push({
        repo: r.full_name,
        number: item.number,
        title: item.title,
        labels: item.labels.map((l) => (typeof l === "string" ? l : (l.name ?? ""))).filter(Boolean),
        bodyExcerpt: body.length > 300 ? `${body.slice(0, 299)}…` : body,
        comments: item.comments,
        createdAt: item.created_at,
      });
    }
  }
  return out;
}

/** Batch upsert/schedule items from `apps/api` or Manage tab. */
export async function scheduleChallenges(
  seasonId: string,
  items: Array<ReturnType<typeof ScheduleItem.parse>>,
  source: "agent" | "maintainer",
): Promise<{ ids: string[] }> {
  const { data: season, error } = await db()
    .from("seasons")
    .select("org_id, orgs!inner(id, login, github_org_id, installation_id)")
    .eq("id", seasonId)
    .maybeSingle();
  if (error || !season) throw new SchedulingError("NOT_FOUND", `Season ${seasonId} not found`);

  const orgRow = season.orgs as unknown as { id: string; login: string; github_org_id: number; installation_id: number | null };
  const orgCtx: OrgContext = {
    id: orgRow.id,
    login: orgRow.login,
    githubOrgId: orgRow.github_org_id,
    installationId: orgRow.installation_id,
  };

  const ids: string[] = [];
  for (const item of items) {
    const res = await scheduleIssue(
      orgCtx,
      {
        season_id: seasonId,
        repo: item.repo,
        issue_number: item.issueNumber,
        type: item.type,
        difficulty: item.difficulty ?? null,
        day_number: item.dayNumber ?? null,
        unlock_at: item.unlockAt,
        claim_duration_minutes: item.claimDurationMinutes,
        max_claim_days: item.maxClaimDays,
        auto_merge: item.autoMerge,
        classification_reason: item.rationale,
      },
      source,
      { dryRun: false },
    );
    if (res.schedule_id) ids.push(res.schedule_id);
  }
  return { ids };
}

export async function updateChallenge(challengeId: string, patch: ReturnType<typeof ChallengePatch.parse>): Promise<void> {
  const { data: row, error } = await db()
    .from("challenges")
    .select("id, seasons!inner(org_id)")
    .eq("id", challengeId)
    .maybeSingle();
  if (error || !row) throw new SchedulingError("NOT_FOUND", `Challenge ${challengeId} not found`);
  const orgId = (row.seasons as unknown as { org_id: string }).org_id;
  await updateSchedule(orgId, {
    schedule_id: challengeId,
    type: patch.type,
    difficulty: patch.difficulty,
    day_number: patch.dayNumber,
    unlock_at: patch.unlockAt,
    claim_duration_minutes: patch.claimDurationMinutes,
    max_claim_days: patch.maxClaimDays,
    auto_merge: patch.autoMerge,
  });
}

/** Remove a challenge that has no live claim and no stars. */
export async function unscheduleChallenge(challengeId: string): Promise<void> {
  const { data: row, error } = await db()
    .from("challenges")
    .select("id, seasons!inner(org_id)")
    .eq("id", challengeId)
    .maybeSingle();
  if (error || !row) throw new SchedulingError("NOT_FOUND", `Challenge ${challengeId} not found`);
  const orgId = (row.seasons as unknown as { org_id: string }).org_id;
  await removeScheduledIssue(orgId, { schedule_id: challengeId });
}
