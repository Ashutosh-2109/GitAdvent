/**
 * Containers for each Pro-mode tab: fetch with hooks, render @gitadvent/ui.
 * Designers: change how things LOOK in packages/ui; this file wires data.
 */
import { useState } from "react";
import type { ApiKeyCreated, ChallengeView, Difficulty, LeaderboardTrack, ManagedSeason, Season, SeasonCreate } from "@gitadvent/shared";
import { DEFAULT_TIMEZONE, addDays, daysBetween, localDate } from "@gitadvent/shared";
import {
  ActiveClaimCard,
  Button,
  CalendarGrid,
  Chip,
  DifficultyCard,
  EmptyState,
  Icon,
  InviteCodeCard,
  JoinLeaderboardForm,
  LeaderboardTable,
  Notice,
  PageHeader,
  Pill,
  ProfileHeader,
  ScheduleTable,
  SeasonBanner,
  Section,
} from "@gitadvent/ui";
import { api } from "../api/client";
import { openIssue, useApp } from "../hooks/app";
import { useAction, useData } from "../hooks/data";
import { useCopy, useJoinSeason } from "../hooks/membership";
import { openInstallPage } from "../install";
import { ChallengeList } from "./ChallengeList";

export function Loading() {
  return <p className="p-4 text-center text-sm text-fg-muted">Loading…</p>;
}

export function ErrorView({ error }: { error: Error }) {
  return <Notice tone="error">{error.message}</Notice>;
}

/** The org's active season + today's challenges (shared by most tabs). */
export function useActiveSeason() {
  const { org } = useApp();
  return useData(() => api.today(org!), [org], !!org, `today:${org}`);
}

/** "Dec 7" from "2026-12-07". */
function shortDate(isoDate: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];
const DIFFICULTY_ORDER: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

type SortMode = "day" | "difficulty";

function sortQueue(list: ChallengeView[], mode: SortMode) {
  const day = (c: ChallengeView) => c.dayNumber ?? 0;
  const level = (c: ChallengeView) => DIFFICULTY_ORDER[c.difficulty ?? "easy"];
  return [...list].sort((a, b) => (mode === "day" ? day(b) - day(a) || level(a) - level(b) : level(a) - level(b) || day(b) - day(a)));
}

/** Today's difficulty overview + the issue queue (today first, then backlog). */
export function TodayView({ compact = false }: { compact?: boolean }) {
  const { org } = useApp();
  const today = useActiveSeason();
  const [sort, setSort] = useState<SortMode>("day");
  if (!today.data) return today.error ? <ErrorView error={today.error} /> : <Loading />;
  const { season, dayNumber } = today.data;
  if (!season) return <EmptyState>No active season for {org} yet.</EmptyState>;

  const unlockNote = `Today's challenges unlock at ${season.unlockTime} (${season.timezone}).`;
  if (compact) {
    return (
      <Section title={dayNumber ? `Day ${dayNumber} of ${season.lengthDays}` : season.name}>
        <ChallengeList compact season={season} todayDayNumber={dayNumber} challenges={today.data.today} empty={unlockNote} />
      </Section>
    );
  }

  const daily = [...today.data.today, ...today.data.backlog];
  const queue = sortQueue(
    daily.filter((c) => c.status !== "merged"),
    sort,
  );
  const todayDate = localDate(new Date(), season.timezone);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Today"
        aside={
          <Chip icon="calendar">
            {shortDate(todayDate)}
            {dayNumber ? ` | Day ${dayNumber}` : ""}
          </Chip>
        }
      />

      <Section title="Difficulty overview">
        <div className="flex flex-col gap-[9px]">
          {DIFFICULTIES.map((d) => {
            const all = daily.filter((c) => c.difficulty === d);
            const merged = all.filter((c) => c.status === "merged").length;
            return (
              <DifficultyCard
                key={d}
                difficulty={d}
                count={all.length - merged}
                progress={all.length ? merged / all.length : 0}
                progressLabel={`${merged} of ${all.length} ${d} issues merged so far`}
              />
            );
          })}
        </div>
      </Section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-[27px] leading-[34px] font-bold tracking-[-0.8px] text-fg">Issue queue</h2>
          <Pill>
            {queue.length} issue{queue.length === 1 ? "" : "s"}
          </Pill>
          <button className="ml-auto" onClick={() => setSort(sort === "day" ? "difficulty" : "day")} title="Sort by day or by difficulty">
            <Pill className="hover:brightness-125">
              <Icon name="sort" size={12} />
              {sort === "day" ? "by day" : "by level"}
            </Pill>
          </button>
        </div>
        <ChallengeList season={season} todayDayNumber={dayNumber} challenges={queue} empty={unlockNote} />
      </section>
    </div>
  );
}

export function SeasonIssuesView() {
  const today = useActiveSeason();
  if (!today.data) return today.error ? <ErrorView error={today.error} /> : <Loading />;
  const { season, dayNumber } = today.data;
  if (!season) return <EmptyState>No active season.</EmptyState>;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Season" aside={dayNumber ? <Chip icon="calendar">Day {dayNumber}</Chip> : undefined} />
      <Section title="Season issues · renew your claim daily">
        <ChallengeList season={season} todayDayNumber={dayNumber} challenges={today.data.seasonIssues} empty="No season-long issues this season." />
      </Section>
    </div>
  );
}

export function CalendarView() {
  const today = useActiveSeason();
  const season = today.data?.season;
  const cal = useData(() => api.calendar(season!.id), [season?.id], !!season, `calendar:${season?.id}`);
  if (today.data && !season) return <EmptyState>No active season.</EmptyState>;
  const range = season && `${shortDate(season.startsOn, { month: "short", day: "2-digit" })}–${shortDate(addDays(season.startsOn, season.lengthDays - 1), { day: "2-digit" })}`;
  return (
    <div className="flex flex-col gap-[17px]">
      <PageHeader title="Calendar" aside={range ? <Chip icon="calendar">{range}</Chip> : undefined} />
      {!cal.data ? cal.error ? <ErrorView error={cal.error} /> : <Loading /> : <CalendarGrid days={cal.data.days} todayDayNumber={today.data?.dayNumber ?? null} />}
    </div>
  );
}

export function LeaderboardView() {
  const { me } = useApp();
  const today = useActiveSeason();
  const [track, setTrack] = useState<LeaderboardTrack>("overall");
  const seasonId = today.data?.season?.id;
  const board = useData(() => api.leaderboard(seasonId!, track), [seasonId, track], !!seasonId, `leaderboard:${seasonId}:${track}`);
  const body =
    today.data && !today.data.season ? (
      <EmptyState>No active season.</EmptyState>
    ) : !board.data ? (
      board.error ? <ErrorView error={board.error} /> : <Loading />
    ) : (
      <LeaderboardTable rows={board.data.rows} track={track} viewerId={me.data?.member.id} onTrackChange={setTrack} />
    );
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Leaderboard" subtitle="Contribution rankings across GitAdvent." />
      {body}
    </div>
  );
}

export function MeView() {
  const { me, signOut, org, setOrg } = useApp();
  if (!me.data) return me.error ? <ErrorView error={me.error} /> : <Loading />;
  const { member, stars, streak, activeClaims, orgs } = me.data;
  const joinedSeasons = me.data.joinedSeasons ?? [];
  return (
    <div className="flex min-h-[calc(100vh-110px)] flex-col justify-between gap-6">
      <div className="flex flex-col gap-[26px]">
        <ProfileHeader member={member} stars={stars} streak={streak} />
        <Section title="Your active claims" aside={`${activeClaims.length} active`}>
          {activeClaims.length === 0 ? (
            <EmptyState>No active claims. Pick one from Today.</EmptyState>
          ) : (
            <div className="flex flex-col gap-2.5">
              {activeClaims.map((c) => (
                <ActiveClaimCard key={c.id} challenge={c} onOpen={() => openIssue(c)} />
              ))}
            </div>
          )}
        </Section>
        <YourLeaderboards seasons={joinedSeasons} />
        {orgs.length > 1 && (
          <Section title="Organisation">
            <select className="rounded-[10px] border border-border-strong bg-surface-2 px-2 py-1.5 text-sm text-fg" value={org ?? ""} onChange={(e) => setOrg(e.target.value)}>
              {orgs.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </Section>
        )}
        <Section title="Your project">
          <div className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-3">
            <p className="text-xs text-fg-muted">
              Run a season on your own repos: install the GitAdvent GitHub App on your account or org and pick the repos. Owners and org admins then get a Manage tab here.
            </p>
            <Button variant="secondary" className="self-start" onClick={openInstallPage}>
              Add your project
            </Button>
          </div>
        </Section>
      </div>
      <div className="flex flex-col gap-3.5">
        <div className="h-px bg-border" />
        <Button variant="danger" size="lg" icon="log-out" className="w-full" onClick={() => void signOut()}>
          Sign Out
        </Button>
      </div>
    </div>
  );
}

/** The seasons this member joined, plus "Join another leaderboard" with an invite code. */
function YourLeaderboards({ seasons }: { seasons: Season[] }) {
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState<string | null>(null);
  const { join, busy, error, clearError } = useJoinSeason((res) => {
    setJoining(false);
    setJoined(res.alreadyMember ? `You're already in ${res.season.name}.` : `Joined ${res.season.name}. Its challenges are in your tabs now.`);
  });

  return (
    <Section title="Your leaderboards" aside={`${seasons.length} joined`}>
      <div className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-3">
        {seasons.length === 0 ? (
          <p className="text-xs text-fg-muted">You haven't joined a leaderboard yet.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {seasons.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-semibold text-fg">
                  {s.name} <span className="font-normal text-fg-muted">· {s.orgLogin}</span>
                </span>
                <span className="shrink-0 text-[11px] text-fg-muted">{s.status === "draft" ? `starts ${shortDate(s.startsOn)}` : "live"}</span>
              </li>
            ))}
          </ul>
        )}
        {joined && <Notice>{joined}</Notice>}
        {joining ? (
          <JoinLeaderboardForm
            busy={busy}
            error={error}
            onJoin={(code) => void join(code)}
            onCancel={() => {
              setJoining(false);
              clearError();
            }}
          />
        ) : (
          <Button
            variant="secondary"
            className="self-start"
            onClick={() => {
              setJoining(true);
              setJoined(null);
            }}
          >
            Join another leaderboard
          </Button>
        )}
      </div>
    </Section>
  );
}

// ---------- Maintainers ----------

function daysLeft(season: Season, now: Date): number | null {
  const today = localDate(now, season.timezone);
  if (today < season.startsOn) return null;
  const last = addDays(season.startsOn, season.lengthDays - 1);
  return Math.max(0, daysBetween(today, last) + 1);
}

export function ManageView() {
  const { org } = useApp();
  const today = useActiveSeason();
  const season = today.data?.season;
  const schedule = useData(() => api.schedule(season!.id), [season?.id], !!season, `schedule:${season?.id}`);
  // No active season: drafts (from the agent's create_season, say) can be started from here.
  const noSeason = !!org && today.data?.season === null;
  const seasons = useData(() => api.seasons(org!), [org, noSeason], noSeason, `seasons:${org}`);
  const drafts = seasons.data?.seasons.filter((s) => s.status === "draft") ?? [];
  const action = useAction();
  const [key, setKey] = useState<ApiKeyCreated | null>(null);
  // The season this view just created: its code gets the big "share this" card.
  const [created, setCreated] = useState<ManagedSeason | null>(null);
  const copy = useCopy();

  if (!today.data) return today.error ? <ErrorView error={today.error} /> : <Loading />;

  const inviteCard = (s: ManagedSeason) => (
    <InviteCodeCard
      code={s.inviteCode}
      seasonName={s.name}
      created={created?.id === s.id}
      copied={copy.isCopied(s.inviteCode)}
      onCopy={() => void copy.copy(s.inviteCode)}
      busy={action.busy}
      onRegenerate={() => void action.run(() => api.rotateInviteCode(s.id))}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <PageHeader title="Manage Issues" subtitle="Configure and organize your seasonal challenges." />
        {action.error && <Notice tone="error">{action.error}</Notice>}

        {season ? (
          <>
            {schedule.data && inviteCard(schedule.data.season)}
            <SeasonBanner name={season.name} daysLeft={daysLeft(season, new Date())} unlockTime={season.unlockTime} />
            {!schedule.data ? (
              schedule.error ? <ErrorView error={schedule.error} /> : <Loading />
            ) : schedule.data.challenges.length === 0 ? (
              <EmptyState>Nothing scheduled yet — run your agent's GitAdvent task.</EmptyState>
            ) : (
              <ScheduleTable
                challenges={schedule.data.challenges}
                lengthDays={season.lengthDays}
                onOpen={openIssue}
                onChange={(id, patch) => void action.run(() => api.patchChallenge(id, patch))}
                onRemove={(id) => void action.run(() => api.deleteChallenge(id))}
              />
            )}
          </>
        ) : (
          <>
            {created && inviteCard(created)}
            {drafts.length > 0 && (
              <DraftSeasons
                drafts={drafts}
                busy={action.busy}
                isCopied={copy.isCopied}
                onCopy={(code) => void copy.copy(code)}
                onStart={(id) => void action.run(() => api.patchSeason(id, { status: "active" }))}
              />
            )}
            <CreateSeasonForm
              org={org!}
              busy={action.busy}
              onCreate={async (body) => {
                const season = await action.run(() => api.createSeason(org!, body));
                if (season) setCreated(season);
              }}
            />
          </>
        )}
      </div>

      <Section title="Repositories">
        <div className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-3">
          <p className="text-xs text-fg-muted">Choose which of {org}'s repos GitAdvent can schedule issues from.</p>
          <Button variant="secondary" className="self-start" onClick={openInstallPage}>
            Change repos on GitHub
          </Button>
        </div>
      </Section>

      <Section title="Agent access (MCP)">
        <div className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-3">
          <p className="text-xs text-fg-muted">Create a key for your AI agent, then add the GitAdvent MCP server to it. The key is shown once.</p>
          {key ? (
            <code className="block rounded-[10px] border border-border bg-canvas p-2 font-mono text-xs break-all text-accent-text">{key.key}</code>
          ) : (
            <Button variant="secondary" className="self-start" disabled={action.busy} onClick={async () => setKey((await action.run(() => api.createApiKey(org!))) ?? null)}>
              Generate MCP key
            </Button>
          )}
        </div>
      </Section>
    </div>
  );
}

function DraftSeasons({
  drafts,
  busy,
  onStart,
  onCopy,
  isCopied,
}: {
  drafts: ManagedSeason[];
  busy: boolean;
  onStart: (id: string) => void;
  onCopy: (code: string) => void;
  isCopied: (code: string) => boolean;
}) {
  return (
    <Section title="Draft seasons">
      <div className="flex flex-col gap-2.5">
        {drafts.map((d) => (
          <div key={d.id} className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-fg">{d.name}</p>
              <p className="text-xs text-fg-muted">
                {shortDate(d.startsOn)} – {shortDate(addDays(d.startsOn, d.lengthDays - 1))} · unlocks {d.unlockTime}
              </p>
              <button className="mt-0.5 text-xs text-fg-muted hover:text-fg" title="Copy invite code (members can join a draft early)" onClick={() => onCopy(d.inviteCode)}>
                Code <span className="font-mono font-semibold tracking-[1.5px] text-accent-text">{d.inviteCode}</span> · {isCopied(d.inviteCode) ? "copied" : "copy"}
              </button>
            </div>
            <Button disabled={busy} onClick={() => onStart(d.id)}>
              Start season
            </Button>
          </div>
        ))}
      </div>
    </Section>
  );
}

function CreateSeasonForm({ org, onCreate, busy }: { org: string; onCreate: (s: SeasonCreate) => void | Promise<void>; busy: boolean }) {
  const tomorrow = addDays(localDate(new Date(), DEFAULT_TIMEZONE), 1);
  const [form, setForm] = useState<SeasonCreate>({ name: "Winter Season", startsOn: tomorrow, lengthDays: 10, unlockTime: "18:00", timezone: DEFAULT_TIMEZONE });
  const field = "mt-1 w-full rounded-[8px] border border-border-strong/70 bg-surface-2 px-2 py-1.5 text-sm text-fg";
  const set = <K extends keyof Season>(k: K, v: SeasonCreate[K & keyof SeasonCreate]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Section title={`Start a season for ${org}`}>
      <form
        className="grid grid-cols-2 gap-3 rounded-card border border-border bg-surface p-3 text-xs text-fg-muted"
        onSubmit={(e) => {
          e.preventDefault();
          void onCreate({ ...form, status: "active" });
        }}
      >
        <label className="col-span-2">
          Name
          <input className={field} value={form.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <label>
          Starts on
          <input className={field} type="date" value={form.startsOn} onChange={(e) => set("startsOn", e.target.value)} />
        </label>
        <label>
          Daily unlock ({form.timezone})
          <input className={field} type="time" value={form.unlockTime} onChange={(e) => set("unlockTime", e.target.value)} />
        </label>
        <label>
          Length (7–14 days)
          <input className={field} type="number" min={7} max={14} value={form.lengthDays} onChange={(e) => set("lengthDays", Number(e.target.value))} />
        </label>
        <div className="flex items-end">
          <Button type="submit" disabled={busy} className="w-full">
            Start season
          </Button>
        </div>
      </form>
    </Section>
  );
}
