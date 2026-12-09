/**
 * HTTP helpers: session JWTs, auth middleware, and errors in the shared
 * ApiError shape the extension's client understands.
 */
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { SignJWT, jwtVerify } from "jose";
import type { ErrorCode } from "@gitadvent/shared";
import { env } from "@gitadvent/core";

const STATUS: Record<ErrorCode, 400 | 401 | 403 | 404 | 409 | 502> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  validation: 400,
  not_unlocked: 409,
  already_claimed: 409,
  claim_limit: 409,
  not_claimable: 409,
  not_renewable: 409,
  github_error: 502,
};

export function fail(code: ErrorCode, message: string): never {
  throw new HTTPException(STATUS[code], { res: Response.json({ code, message }, { status: STATUS[code] }) });
}

export const notImplemented = (what: string) => (): never => {
  throw new HTTPException(501, { res: Response.json({ code: "github_error", message: `${what} is not implemented yet` }, { status: 501 }) });
};

export type SessionClaims = { memberId: string; login: string };
const secret = () => new TextEncoder().encode(env.sessionJwtSecret());

export async function signSession(claims: SessionClaims): Promise<string> {
  return new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("30d").sign(secret());
}

export type AuthEnv = { Variables: { session: SessionClaims } };

/** Requires `Authorization: Bearer <session jwt>`; exposes c.get("session"). */
export const requireSession = createMiddleware<AuthEnv>(async (c, next) => {
  const token = c.req.header("authorization")?.replace(/^Bearer /, "");
  if (!token) fail("unauthenticated", "Sign in with GitHub first");
  try {
    const { payload } = await jwtVerify<SessionClaims>(token, secret());
    c.set("session", { memberId: payload.memberId, login: payload.login });
  } catch {
    fail("unauthenticated", "Session expired — sign in again");
  }
  await next();
});
