/**
 * Maintainer roles. org_roles caches each member's role per org; rows older
 * than an hour are re-checked against GitHub. Maintainer = the owner of a
 * personal account used as an "org" (the demo), or an org member with the
 * admin membership role.
 */
import { db, installationOctokit } from "@gitadvent/core";
import { must } from "./data";
import { fail } from "./http";

const ROLE_TTL_MS = 60 * 60_000;

export const ORG_SELECT = "id, login, github_org_id, installation_id";
export type OrgRow = { id: string; login: string; github_org_id: number; installation_id: number | null };
type Role = "maintainer" | "member";
type MemberIdentity = { login: string; github_user_id: number };

/** null = couldn't tell (no installation, GitHub error): keep whatever is cached. */
async function roleFromGithub(org: OrgRow, member: MemberIdentity): Promise<Role | null> {
  if (org.github_org_id === member.github_user_id) return "maintainer";
  if (!org.installation_id) return null;
  try {
    const gh = await installationOctokit(org.installation_id);
    const { data } = await gh.request("GET /orgs/{org}/memberships/{username}", { org: org.login, username: member.login });
    return data.state === "active" && data.role === "admin" ? "maintainer" : "member";
  } catch (e) {
    // 404: not in the org, or the "org" is a personal account they don't own.
    if ((e as { status?: number }).status === 404) return "member";
    // Message only: Octokit errors carry request headers.
    console.error(`[roles] membership check for ${member.login} in ${org.login} failed: ${(e as Error).message}`);
    return null;
  }
}

/** Refreshes this member's missing or stale org_roles rows for `orgs`; returns role by org id. */
export async function syncOrgRoles(memberId: string, orgs: OrgRow[], now = new Date()): Promise<Map<string, Role>> {
  if (orgs.length === 0) return new Map();
  const member = must(await db().from("members").select("login, github_user_id").eq("id", memberId).single(), "load member");
  const cached = must(
    await db()
      .from("org_roles")
      .select("org_id, role, checked_at")
      .eq("member_id", memberId)
      .in(
        "org_id",
        orgs.map((o) => o.id),
      ),
    "load roles",
  );
  const roles = new Map<string, Role>(cached.map((r) => [r.org_id, r.role]));
  const fresh = new Set(cached.filter((r) => now.getTime() - Date.parse(r.checked_at) < ROLE_TTL_MS).map((r) => r.org_id));

  const checked = await Promise.all(
    orgs.filter((o) => !fresh.has(o.id)).map(async (org) => ({ org, role: await roleFromGithub(org, member) })),
  );
  const rows = checked.flatMap(({ org, role }) =>
    role ? [{ org_id: org.id, member_id: memberId, role, checked_at: now.toISOString() }] : [],
  );
  if (rows.length > 0) {
    const { error } = await db().from("org_roles").upsert(rows, { onConflict: "org_id,member_id" });
    if (error) throw new Error(`upsert org_roles: ${error.message}`);
    for (const r of rows) roles.set(r.org_id, r.role);
  }
  return roles;
}

/** 403 unless the member is (freshly) a maintainer of `org`. */
export async function requireMaintainer(memberId: string, org: OrgRow): Promise<void> {
  const roles = await syncOrgRoles(memberId, [org]);
  if (roles.get(org.id) !== "maintainer") fail("forbidden", `Only ${org.login} maintainers can do this`);
}
