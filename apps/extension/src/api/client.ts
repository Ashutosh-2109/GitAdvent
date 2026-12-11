/**
 * Typed client for apps/api. Every response is validated against the zod
 * schemas in @gitadvent/shared, so contract drift fails loudly in dev.
 * With VITE_MOCK=1 the same interface is served from fixtures (see mock.ts).
 */
import {
  ApiError,
  ApiKeyCreated,
  AuthExchangeResponse,
  CalendarResponse,
  ChallengeView,
  ClaimResponse,
  InviteCodeResponse,
  JoinSeasonResponse,
  LeaderboardResponse,
  ManagedSeason,
  MeResponse,
  RepoChallengesResponse,
  ScheduleResponse,
  SeasonsResponse,
  TodayResponse,
} from "@gitadvent/shared";
import type { z } from "zod";
import { getSession } from "../session";
import { mockApi } from "./mock";
import { ApiClientError, type GitAdventApi } from "./types";

export { ApiClientError, type GitAdventApi };

const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8787";

async function request<S extends z.ZodType>(schema: S | null, method: string, path: string, body?: unknown): Promise<z.infer<S>> {
  const session = await getSession();
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(session ? { authorization: `Bearer ${session.token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw new ApiClientError("network", `Can't reach GitAdvent (${(e as Error).message})`);
  }
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = ApiError.safeParse(json);
    throw err.success
      ? new ApiClientError(err.data.code, err.data.message, res.status)
      : new ApiClientError("github_error", `Request failed (${res.status})`, res.status);
  }
  return schema ? schema.parse(json) : (undefined as z.infer<S>);
}

const enc = encodeURIComponent;

export const httpApi: GitAdventApi = {
  exchange: (code) => request(AuthExchangeResponse, "POST", "/auth/github/exchange", { code }),
  me: () => request(MeResponse, "GET", "/me"),
  today: (org) => request(TodayResponse, "GET", `/orgs/${enc(org)}/today`),
  repoChallenges: (repo) => request(RepoChallengesResponse, "GET", `/repos/${repo.split("/").map(enc).join("/")}/challenges`),
  claim: (id, body) => request(ClaimResponse, "POST", `/challenges/${enc(id)}/claim`, body),
  renew: (claimId) => request(ClaimResponse, "POST", `/claims/${enc(claimId)}/renew`),
  release: (claimId) => request(ClaimResponse, "POST", `/claims/${enc(claimId)}/release`),
  leaderboard: (seasonId, track) => request(LeaderboardResponse, "GET", `/seasons/${enc(seasonId)}/leaderboard?track=${track}`),
  calendar: (seasonId) => request(CalendarResponse, "GET", `/seasons/${enc(seasonId)}/calendar`),
  joinSeason: (body) => request(JoinSeasonResponse, "POST", "/seasons/join", body),
  schedule: (seasonId) => request(ScheduleResponse, "GET", `/seasons/${enc(seasonId)}/schedule`),
  patchChallenge: (id, patch) => request(ChallengeView, "PATCH", `/challenges/${enc(id)}`, patch),
  deleteChallenge: async (id) => {
    await request(null, "DELETE", `/challenges/${enc(id)}`);
  },
  seasons: (org) => request(SeasonsResponse, "GET", `/orgs/${enc(org)}/seasons`),
  createSeason: (org, body) => request(ManagedSeason, "POST", `/orgs/${enc(org)}/seasons`, body),
  patchSeason: (id, patch) => request(ManagedSeason, "PATCH", `/seasons/${enc(id)}`, patch),
  rotateInviteCode: (seasonId) => request(InviteCodeResponse, "POST", `/seasons/${enc(seasonId)}/invite-code`),
  createApiKey: (org) => request(ApiKeyCreated, "POST", `/orgs/${enc(org)}/api-keys`),
};

export const isMock = import.meta.env.VITE_MOCK === "1";
export const api: GitAdventApi = isMock ? mockApi : httpApi;
