/**
 * GitHub App user-to-server tokens. Claim comments are posted from the
 * member's own account, so we keep their token in github_tokens (never
 * returned by the API) and refresh it when it is about to expire (8h).
 */
import { db } from "../db";
import { githubApp } from "./app";

/** Refresh this long before expiry so a request never races the deadline. */
const REFRESH_MARGIN_MS = 5 * 60_000;

type Authentication = { token: string; refreshToken?: string; expiresAt?: string };

function tokenRow(memberId: string, auth: Authentication) {
  return {
    member_id: memberId,
    access_token: auth.token,
    refresh_token: auth.refreshToken ?? null,
    expires_at: auth.expiresAt ?? null,
  };
}

/** Swaps an OAuth web-flow code for a user token. */
export async function exchangeUserCode(code: string): Promise<Authentication> {
  const { authentication } = await githubApp().oauth.createToken({ code });
  return authentication;
}

export async function storeUserToken(memberId: string, auth: Authentication): Promise<void> {
  const { error } = await db().from("github_tokens").upsert(tokenRow(memberId, auth), { onConflict: "member_id" });
  if (error) throw new Error(`store github token: ${error.message}`);
}

export class UserTokenMissing extends Error {}

/** Octokit acting as the member. Throws UserTokenMissing if they must sign in again. */
export async function userOctokit(memberId: string) {
  const { data: row, error } = await db().from("github_tokens").select("*").eq("member_id", memberId).maybeSingle();
  if (error) throw new Error(`load github token: ${error.message}`);
  if (!row) throw new UserTokenMissing("No GitHub token on file");

  let token = row.access_token;
  const expiring = row.expires_at && Date.parse(row.expires_at) - REFRESH_MARGIN_MS <= Date.now();
  if (expiring) {
    if (!row.refresh_token) throw new UserTokenMissing("GitHub token expired");
    try {
      const { authentication } = await githubApp().oauth.refreshToken({ refreshToken: row.refresh_token });
      await storeUserToken(memberId, authentication);
      token = authentication.token;
    } catch (e) {
      throw new UserTokenMissing(`GitHub token refresh failed: ${(e as Error).message}`);
    }
  }
  return githubApp().oauth.getUserOctokit({ token });
}
