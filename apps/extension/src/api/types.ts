import type {
  ApiKeyCreated,
  AuthExchangeResponse,
  CalendarResponse,
  ChallengePatch,
  ChallengeView,
  ClaimRequest,
  ClaimResponse,
  ErrorCode,
  InviteCodeResponse,
  JoinSeasonRequest,
  JoinSeasonResponse,
  LeaderboardResponse,
  LeaderboardTrack,
  MeResponse,
  RepoChallengesResponse,
  ManagedSeason,
  ScheduleResponse,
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
  joinSeason(body: JoinSeasonRequest): Promise<JoinSeasonResponse>;
  // maintainers
  schedule(seasonId: string): Promise<ScheduleResponse>;
  patchChallenge(id: string, patch: ChallengePatch): Promise<ChallengeView>;
  deleteChallenge(id: string): Promise<void>;
  seasons(org: string): Promise<SeasonsResponse>;
  createSeason(org: string, body: SeasonCreate): Promise<ManagedSeason>;
  patchSeason(id: string, patch: SeasonPatch): Promise<ManagedSeason>;
  rotateInviteCode(seasonId: string): Promise<InviteCodeResponse>;
  createApiKey(org: string): Promise<ApiKeyCreated>;
}
