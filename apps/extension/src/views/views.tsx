/**
 * Containers for each Pro-mode tab: fetch with hooks, render @gitadvent/ui.
 * Designers: change how things LOOK in packages/ui; this file wires data.
 */
import { useState } from "react";
import type { ApiKeyCreated, LeaderboardTrack, Season, SeasonCreate } from "@gitadvent/shared";
import { DEFAULT_TIMEZONE, addDays, localDate } from "@gitadvent/shared";
import { Button, CalendarGrid, EmptyState, LeaderboardTable, Notice, ProfileHeader, ScheduleTable, Section } from "@gitadvent/ui";
import { api } from "../api/client";
import { openIssue, useApp } from "../hooks/app";
import { useAction, useData } from "../hooks/data";
import { ChallengeList } from "./ChallengeList";

export function Loading() {
  return <p className="p-4 text-center text-sm text-fg-muted">Loading…</p>;
}

export function ErrorView({ error }: { error: Error }) {
  return <Notice tone="error">{error.message}</Notice>;
}

/** The org's active season + today's challenges (shared by most tabs). */
function useActiveSeason() {
  const { org } = useApp();
  return useData(() => api.today(org!), [org], !!org);
}

/** Today's 3 challenges + backlog. */
export function TodayView({ compact = false }: { compact?: boolean }) {
  const { org } = useApp();
  const today = useActiveSeason();
  if (!today.data) return today.error ? <ErrorView error={today.error} /> : <Loading />;
  const { season, dayNumber } = today.data;
  if (!season) return <EmptyState>No active season for {org} yet.</EmptyState>;

  return (
    <div className="space-y-4">
      <Section title={dayNumber ? `Day ${dayNumber} of ${season.lengthDays}` : season.name}>
        <ChallengeList
          compact={compact}
          season={season}
          todayDayNumber={dayNumber}
          challenges={today.data.today}
          empty={`Today's challenges unlock at ${season.unlockTime} (${season.timezone}).`}
        />
      </Section>
      {!compact && today.data.backlog.length > 0 && (
        <Section title="Backlog — still earns stars">
          <ChallengeList season={season} todayDayNumber={dayNumber} challenges={today.data.backlog} />
        </Section>
      )}
    </div>
  );
}

export function SeasonIssuesView() {
  const today = useActiveSeason();
  if (!today.data) return today.error ? <ErrorView error={today.error} /> : <Loading />;
  const { season } = today.data;
  if (!season) return <EmptyState>No active season.</EmptyState>;
  return (
    <Section title="Season issues · renew your claim daily">
      <ChallengeList season={season} todayDayNumber={today.data.dayNumber} challenges={today.data.seasonIssues} empty="No season-long issues this season." />
    </Section>
  );
}

export function CalendarView() {
  const today = useActiveSeason();
  const seasonId = today.data?.season?.id;
  const cal = useData(() => api.calendar(seasonId!), [seasonId], !!seasonId);
  if (today.data && !today.data.season) return <EmptyState>No active season.</EmptyState>;
  if (!cal.data) return cal.error ? <ErrorView error={cal.error} /> : <Loading />;
  return <CalendarGrid days={cal.data.days} todayDayNumber={today.data?.dayNumber ?? null} />;
}

export function LeaderboardView() {
  const { me } = useApp();
  const today = useActiveSeason();
  const [track, setTrack] = useState<LeaderboardTrack>("overall");
  const seasonId = today.data?.season?.id;
  const board = useData(() => api.leaderboard(seasonId!, track), [seasonId, track], !!seasonId);
  if (today.data && !today.data.season) return <EmptyState>No active season.</EmptyState>;
  if (!board.data) return board.error ? <ErrorView error={board.error} /> : <Loading />;
  return <LeaderboardTable rows={board.data.rows} track={track} viewerId={me.data?.member.id} onTrackChange={setTrack} />;
}

export function MeView() {
  const { me, signOut, org, setOrg } = useApp();
  if (!me.data) return me.error ? <ErrorView error={me.error} /> : <Loading />;
  const { member, stars, streak, activeClaims, orgs } = me.data;
  return (
    <div className="space-y-4">
      <ProfileHeader member={member} stars={stars} streak={streak} />
      <Section title="Your active claims">
        {activeClaims.length === 0 ? (
          <EmptyState>No active claims.</EmptyState>
        ) : (
          <ul className="space-y-1 text-sm">
            {activeClaims.map((c) => (
              <li key={c.id}>
                <button className="hover:underline" onClick={() => openIssue(c)}>
                  {c.repo}#{c.issueNumber} — {c.title}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      {orgs.length > 1 && (
        <Section title="Organisation">
          <select className="rounded border border-border bg-surface px-2 py-1 text-sm" value={org ?? ""} onChange={(e) => setOrg(e.target.value)}>
            {orgs.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </Section>
      )}
      <Button variant="secondary" onClick={() => void signOut()}>
        Sign out
      </Button>
    </div>
  );
}

// ---------- Maintainers ----------

export function ManageView() {
  const { org } = useApp();
  const today = useActiveSeason();
  const season = today.data?.season;
  const schedule = useData(() => api.schedule(season!.id), [season?.id], !!season);
  const action = useAction();
  const [key, setKey] = useState<ApiKeyCreated | null>(null);

  if (!today.data) return today.error ? <ErrorView error={today.error} /> : <Loading />;

  return (
    <div className="space-y-5">
      {action.error && <Notice tone="error">{action.error}</Notice>}

      {season ? (
        <Section title={`${season.name} · ${season.lengthDays} days · unlocks ${season.unlockTime}`}>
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
        </Section>
      ) : (
        <CreateSeasonForm org={org!} onCreate={(body) => void action.run(() => api.createSeason(org!, body))} busy={action.busy} />
      )}

      <Section title="Agent access (MCP)">
        <p className="text-xs text-fg-muted">
          Create a key for your AI agent, then add the GitAdvent MCP server to it. The key is shown once.
        </p>
        {key ? (
          <code className="block break-all rounded-md bg-surface-2 p-2 font-mono text-xs">{key.key}</code>
        ) : (
          <Button variant="secondary" disabled={action.busy} onClick={async () => setKey((await action.run(() => api.createApiKey(org!))) ?? null)}>
            Generate MCP key
          </Button>
        )}
      </Section>
    </div>
  );
}

function CreateSeasonForm({ org, onCreate, busy }: { org: string; onCreate: (s: SeasonCreate) => void; busy: boolean }) {
  const tomorrow = addDays(localDate(new Date(), DEFAULT_TIMEZONE), 1);
  const [form, setForm] = useState<SeasonCreate>({ name: "Winter Season", startsOn: tomorrow, lengthDays: 10, unlockTime: "18:00", timezone: DEFAULT_TIMEZONE });
  const field = "w-full rounded border border-border bg-surface px-2 py-1 text-sm";
  const set = <K extends keyof Season>(k: K, v: SeasonCreate[K & keyof SeasonCreate]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Section title={`Start a season for ${org}`}>
      <form
        className="grid grid-cols-2 gap-2 text-xs"
        onSubmit={(e) => {
          e.preventDefault();
          onCreate(form);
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
          <Button type="submit" disabled={busy}>
            Create season
          </Button>
        </div>
      </form>
    </Section>
  );
}
