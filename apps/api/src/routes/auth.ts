/** POST /auth/github/exchange: OAuth code → GitHub App user token → member + session. */
import type { Context } from "hono";
import { db, exchangeUserCode, githubApp, storeUserToken } from "@gitadvent/core";
import { AuthExchangeRequest, AuthExchangeResponse } from "@gitadvent/shared";
import { must, toMember } from "../data";
import { fail, signSession } from "../http";

export async function exchange(c: Context) {
  const body = AuthExchangeRequest.safeParse(await c.req.json().catch(() => null));
  if (!body.success) fail("validation", "Missing OAuth code");

  let auth: Awaited<ReturnType<typeof exchangeUserCode>>;
  try {
    auth = await exchangeUserCode(body.data.code);
  } catch (e) {
    // Message only: Octokit errors carry the request, which includes the client secret.
    console.error(`[auth] code exchange failed: ${(e as Error).message}`);
    fail("unauthenticated", "GitHub sign-in failed, try again");
  }

  const gh = await githubApp().oauth.getUserOctokit({ token: auth.token });
  const { data: user } = await gh.request("GET /user");

  const member = must(
    await db()
      .from("members")
      .upsert({ github_user_id: Number(user.id), login: user.login, avatar_url: user.avatar_url }, { onConflict: "github_user_id" })
      .select("id, login, avatar_url")
      .single(),
    "upsert member",
  );
  await storeUserToken(member.id, auth);

  const token = await signSession({ memberId: member.id, login: member.login });
  return c.json(AuthExchangeResponse.parse({ token, member: toMember(member) }));
}
