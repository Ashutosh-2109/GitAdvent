import type {
  ApiKeyCreated,
  AuthExchangeResponse,
  CalendarResponse,
  ChallengePatch,
  ChallengeView,
  ClaimRequest,
  ClaimResponse,
  ErrorCode,
  LeaderboardResponse,
  LeaderboardTrack,
  MeResponse,
  RepoChallengesResponse,
  ScheduleResponse,
  Season,
  SeasonCreate,
  SeasonPatch,
  SeasonsResponse,
  TodayResponse,
} from "@gitadvent/shared";

export class ApiClientError extends Error {
  constructor(
    public code: ErrorCode | "network",
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

export interface GitAdventApi {
  exchange(code: string): Promise<AuthExchangeResponse>;
  me(): Promise<MeResponse>;
  today(org: string): Promise<TodayResponse>;
  repoChallenges(repo: string): Promise<RepoChallengesResponse>;
  claim(challengeId: string, body: ClaimRequest): Promise<ClaimResponse>;
  renew(claimId: string): Promise<ClaimResponse>;
  release(claimId: string): Promise<ClaimResponse>;
  leaderboard(seasonId: string, track: LeaderboardTrack): Promise<LeaderboardResponse>;
  calendar(seasonId: string): Promise<CalendarResponse>;
  // maintainers
  schedule(seasonId: string): Promise<ScheduleResponse>;
  patchChallenge(id: string, patch: ChallengePatch): Promise<ChallengeView>;
  deleteChallenge(id: string): Promise<void>;
  seasons(org: string): Promise<SeasonsResponse>;
  createSeason(org: string, body: SeasonCreate): Promise<Season>;
  patchSeason(id: string, patch: SeasonPatch): Promise<Season>;
  createApiKey(org: string): Promise<ApiKeyCreated>;
}
