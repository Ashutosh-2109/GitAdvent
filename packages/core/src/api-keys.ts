/**
 * API key generation, SHA-256 hashing, and Bearer verification for apps/mcp
 * and apps/api (`POST /orgs/:org/api-keys`).
 */
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";

export type AuthenticatedOrg = {
  apiKeyId: string;
  org: {
    id: string;
    login: string;
    githubOrgId: number;
    installationId: number | null;
  };
};

/** Deterministic SHA-256 hex digest stored in `api_keys.key_hash`. */
export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey, "utf8").digest("hex");
}

/** Generates a new raw API key (shown once), its prefix, and its SHA-256 hash. */
export function generateApiKey(): { rawKey: string; prefix: string; keyHash: string } {
  const secret = randomBytes(24).toString("hex");
  const rawKey = `ga_live_${secret}`;
  const prefix = rawKey.slice(0, 16);
  return { rawKey, prefix, keyHash: hashApiKey(rawKey) };
}

/**
 * Verifies a raw Bearer API key against `api_keys` (not revoked), updates
 * `last_used_at`, and returns the owning organization.
 */
export async function authenticateApiKey(rawKey: string): Promise<AuthenticatedOrg | null> {
  const trimmed = rawKey.trim();
  if (!trimmed) return null;

  const keyHash = hashApiKey(trimmed);
  const client = db();

  const { data: keyRow, error: keyErr } = await client
    .from("api_keys")
    .select("id, org_id")
    .eq("key_hash", keyHash)
    .is("revoked_at", null)
    .maybeSingle();

  if (keyErr) throw new Error(`Failed to verify API key: ${keyErr.message}`);
  if (!keyRow) return null;

  const { data: orgRow, error: orgErr } = await client
    .from("orgs")
    .select("id, login, github_org_id, installation_id")
    .eq("id", keyRow.org_id)
    .maybeSingle();

  if (orgErr) throw new Error(`Failed to load API key organization: ${orgErr.message}`);
  if (!orgRow) return null;

  const { error: touchErr } = await client
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", keyRow.id);
  if (touchErr) {
    console.error(`[api-keys] failed to update last_used_at for ${keyRow.id}:`, touchErr.message);
  }

  return {
    apiKeyId: keyRow.id,
    org: {
      id: orgRow.id,
      login: orgRow.login,
      githubOrgId: orgRow.github_org_id,
      installationId: orgRow.installation_id,
    },
  };
}

/**
 * Creates and persists a new API key for `orgLogin`. The plaintext key is
 * returned once and never stored.
 */
export async function createOrgApiKey(input: {
  orgLogin: string;
  createdByMemberId?: string;
  createdByLogin?: string;
}): Promise<{ id: string; prefix: string; key: string; orgId: string; orgLogin: string }> {
  const client = db();

  const { data: org, error: orgErr } = await client
    .from("orgs")
    .select("id, login")
    .ilike("login", input.orgLogin)
    .maybeSingle();

  if (orgErr) throw new Error(`Failed to look up org "${input.orgLogin}": ${orgErr.message}`);
  if (!org) throw new Error(`Organization "${input.orgLogin}" not found in orgs table`);

  let memberId = input.createdByMemberId;
  if (!memberId && input.createdByLogin) {
    const { data: member, error: mErr } = await client
      .from("members")
      .select("id")
      .ilike("login", input.createdByLogin)
      .maybeSingle();
    if (mErr) throw new Error(`Failed to look up member "${input.createdByLogin}": ${mErr.message}`);
    if (!member) throw new Error(`Member "${input.createdByLogin}" not found in members table`);
    memberId = member.id;
  }

  if (!memberId) {
    const { data: roleRow, error: rErr } = await client
      .from("org_roles")
      .select("member_id, role")
      .eq("org_id", org.id)
      .order("role", { ascending: true }) // 'maintainer' sorts before 'member'
      .limit(1)
      .maybeSingle();
    if (rErr) throw new Error(`Failed to look up org maintainer: ${rErr.message}`);
    memberId = roleRow?.member_id;
  }

  if (!memberId) {
    throw new Error(`No member found for org "${org.login}" in org_roles; pass --member <github-login>`);
  }

  const { rawKey, prefix, keyHash } = generateApiKey();
  const { data: inserted, error: insertErr } = await client
    .from("api_keys")
    .insert({
      org_id: org.id,
      created_by: memberId,
      key_hash: keyHash,
      prefix,
    })
    .select("id, prefix")
    .single();

  if (insertErr) throw new Error(`Failed to insert API key: ${insertErr.message}`);
  return { id: inserted.id, prefix: inserted.prefix, key: rawKey, orgId: org.id, orgLogin: org.login };
}
