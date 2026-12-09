/**
 * Ladle stories — run `pnpm ui` from the repo root and open the printed URL.
 * Everything renders from fixtures, so no backend or login is needed.
 */
import { useState } from "react";
import type { Story } from "@ladle/react";
import { highlightState, type LeaderboardTrack } from "@gitadvent/shared";
import { makeFixtures } from "@gitadvent/shared/fixtures";
import { ChallengeCard } from "./ChallengeCard";
import { ClaimDialog } from "./ClaimDialog";
import { CalendarGrid, LeaderboardTable, ProfileHeader } from "./boards";
import { ScheduleTable } from "./ScheduleTable";
import { Button, Countdown, StarIcon, Tabs } from "./primitives";

const f = makeFixtures();
const all = [...f.today.today, ...f.today.backlog, ...f.today.seasonIssues];

export default { title: "Components" };

export const AllStates: Story = () => (
  <div className="max-w-sm space-y-2">
    {all.map((c) => {
      const state = highlightState(c, f.me.id, f.today.dayNumber, f.now)!;
      return (
        <ChallengeCard
          key={c.id}
          challenge={c}
          state={state}
          myStars={c.status === "pr_open" ? ["pr"] : []}
          onOpen={() => {}}
          onClaim={() => {}}
          onRenew={() => {}}
          onRelease={() => {}}
        />
      );
    })}
  </div>
);

export const Compact: Story = () => (
  <div className="w-[340px] space-y-2">
    {f.today.today.map((c) => (
      <ChallengeCard key={c.id} compact challenge={c} state={highlightState(c, f.me.id, f.today.dayNumber, f.now)!} onClaim={() => {}} />
    ))}
  </div>
);

export const ClaimLimitReached: Story = () => (
  <div className="max-w-sm">
    <ChallengeCard challenge={f.today.today[0]!} state="today" blockReason="claim_limit" onClaim={() => {}} />
  </div>
);

export const ClaimFlow: Story = () => (
  <div className="max-w-sm">
    <ClaimDialog challenge={f.today.today[2]!} defaults={f.season.defaults} timezone={f.season.timezone} onConfirm={() => {}} onCancel={() => {}} />
  </div>
);

export const Profile: Story = () => (
  <div className="max-w-sm">
    <ProfileHeader member={f.me} stars={f.meResponse.stars} streak={f.meResponse.streak} />
  </div>
);

export const Leaderboard: Story = () => {
  const [track, setTrack] = useState<LeaderboardTrack>("overall");
  return (
    <div className="max-w-sm">
      <LeaderboardTable rows={f.leaderboard.rows} track={track} viewerId={f.me.id} onTrackChange={setTrack} />
    </div>
  );
};

export const Calendar: Story = () => (
  <div className="max-w-md">
    <CalendarGrid days={f.calendar.days} todayDayNumber={f.today.dayNumber} />
  </div>
);

export const Schedule: Story = () => (
  <div className="max-w-lg">
    <ScheduleTable challenges={f.schedule.challenges} lengthDays={f.season.lengthDays} onChange={() => {}} onRemove={() => {}} />
  </div>
);

export const Primitives: Story = () => {
  const [tab, setTab] = useState<"a" | "b">("a");
  return (
    <div className="max-w-sm space-y-4">
      <div className="flex gap-2">
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
      </div>
      <div className="flex gap-1">
        <StarIcon track="easy" kind="pr" size={24} />
        <StarIcon track="medium" kind="pr" size={24} />
        <StarIcon track="hard" kind="pr" size={24} />
        <StarIcon track="easy" kind="merge" size={24} />
        <StarIcon track="season" kind="pr" size={24} />
        <StarIcon track="season" kind="merge" size={24} />
      </div>
      <Countdown until={new Date(Date.now() + 25 * 60_000).toISOString()} />
      <Tabs tabs={[{ id: "a", label: "Today" }, { id: "b", label: "Leaderboard" }]} active={tab} onChange={setTab} />
    </div>
  );
};
