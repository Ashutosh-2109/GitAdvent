/**
 * Whole Pro-mode screens at side-panel width (432px), one per frame in the
 * final Figma design. Built only from fixtures + display components.
 */
import { useState, type ReactNode } from "react";
import type { Story } from "@ladle/react";
import { highlightState, type ChallengeView, type Difficulty, type LeaderboardTrack } from "@gitadvent/shared";
import { makeFixtures } from "@gitadvent/shared/fixtures";
import { ActiveClaimCard, CalendarGrid, LeaderboardTable, ProfileHeader } from "./boards";
import { ChallengeCard, DifficultyCard } from "./ChallengeCard";
import { NotificationsPopover, TopNav, type NavTab } from "./navigation";
import { Icon } from "./icons";
import { Button, Chip, PageHeader, Pill, Section } from "./primitives";
import { ScheduleTable, SeasonBanner } from "./ScheduleTable";

const f = makeFixtures();
const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

export default { title: "Screens" };

type Tab = "today" | "season" | "calendar" | "leaderboard" | "me" | "manage";
const TABS: NavTab<Tab>[] = [
  { id: "today", label: "Today", icon: "home" },
  { id: "season", label: "Season", icon: "trophy" },
  { id: "calendar", label: "Calendar", icon: "calendar" },
  { id: "leaderboard", label: "Board", icon: "board" },
  { id: "manage", label: "Manage", icon: "gear" },
];

function Frame({ tab, children }: { tab: Tab; children: ReactNode }) {
  return (
    <div className="-m-4 w-[432px] min-h-screen bg-canvas">
      <TopNav tabs={TABS} active={tab} onChange={() => {}} avatarUrl={f.me.avatarUrl} login={f.me.login} unread={1} onBell={() => {}} onAvatar={() => {}} avatarActive={tab === "me"} />
      <main className="px-5 pt-5 pb-6">{children}</main>
    </div>
  );
}

const stateOf = (c: ChallengeView) => highlightState(c, f.me.id, f.today.dayNumber, f.now)!;
const myStars = (c: ChallengeView) => f.meResponse.stars.filter((s) => s.challengeId === c.id).map((s) => s.kind);

export const Today: Story = () => {
  const daily = [...f.today.today, ...f.today.backlog];
  return (
    <Frame tab="today">
      <div className="flex flex-col gap-5">
        <PageHeader title="Today" aside={<Chip icon="calendar">Dec 7 | Day {f.today.dayNumber}</Chip>} />
        <Section title="Difficulty overview">
          <div className="flex flex-col gap-[9px]">
            {DIFFICULTIES.map((d, i) => (
              <DifficultyCard key={d} difficulty={d} count={daily.filter((c) => c.difficulty === d).length} progress={[0.3, 0.55, 0.8][i]!} />
            ))}
          </div>
        </Section>
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-[27px] leading-[34px] font-bold tracking-[-0.8px] text-fg">Issue queue</h2>
            <Pill>{daily.length} issues</Pill>
            <Pill className="ml-auto">
              <Icon name="sort" size={12} />
              by day
            </Pill>
          </div>
          <div className="flex flex-col gap-2.5">
            {daily.map((c) => (
              <ChallengeCard key={c.id} challenge={c} state={stateOf(c)} myStars={myStars(c)} onClaim={() => {}} onRelease={() => {}} />
            ))}
          </div>
        </section>
      </div>
    </Frame>
  );
};

export const Season: Story = () => (
  <Frame tab="season">
    <div className="flex flex-col gap-5">
      <PageHeader title="Season" aside={<Chip icon="calendar">Day {f.today.dayNumber}</Chip>} />
      <Section title="Season issues · renew your claim daily">
        <div className="flex flex-col gap-4">
          {f.today.seasonIssues.map((c) => (
            <ChallengeCard
              key={c.id}
              challenge={c}
              state={stateOf(c)}
              myStars={myStars(c)}
              blockReason={c.claim ? null : "claim_limit"}
              onClaim={() => {}}
              onRenew={() => {}}
              onRelease={() => {}}
            />
          ))}
        </div>
      </Section>
    </div>
  </Frame>
);

export const Calendar: Story = () => (
  <Frame tab="calendar">
    <div className="flex flex-col gap-[17px]">
      <PageHeader title="Calendar" aside={<Chip icon="calendar">Dec 07–16</Chip>} />
      <CalendarGrid days={f.calendar.days} todayDayNumber={f.today.dayNumber} />
    </div>
  </Frame>
);

export const Board: Story = () => {
  const [track, setTrack] = useState<LeaderboardTrack>("overall");
  return (
    <Frame tab="leaderboard">
      <div className="flex flex-col gap-5">
        <PageHeader title="Leaderboard" subtitle="Contribution rankings across GitAdvent." />
        <LeaderboardTable rows={f.leaderboard.rows} track={track} viewerId={f.me.id} onTrackChange={setTrack} />
      </div>
    </Frame>
  );
};

export const Me: Story = () => (
  <Frame tab="me">
    <div className="flex min-h-[560px] flex-col justify-between gap-6">
      <div className="flex flex-col gap-[26px]">
        <ProfileHeader member={f.me} stars={f.meResponse.stars} streak={f.meResponse.streak} />
        <Section title="Your active claims" aside={`${f.meResponse.activeClaims.length} active`}>
          {f.meResponse.activeClaims.map((c) => (
            <ActiveClaimCard key={c.id} challenge={c} />
          ))}
        </Section>
      </div>
      <div className="flex flex-col gap-3.5">
        <div className="h-px bg-border" />
        <Button variant="danger" size="lg" icon="log-out" className="w-full">
          Sign Out
        </Button>
      </div>
    </div>
  </Frame>
);

export const Manage: Story = () => (
  <Frame tab="manage">
    <div className="flex flex-col gap-3">
      <PageHeader title="Manage Issues" subtitle="Configure and organize your seasonal challenges." />
      <SeasonBanner name={f.season.name} daysLeft={f.season.lengthDays - (f.today.dayNumber ?? 1) + 1} unlockTime={f.season.unlockTime} />
      <ScheduleTable challenges={f.schedule.challenges} lengthDays={f.season.lengthDays} now={f.now} onChange={() => {}} onRemove={() => {}} />
    </div>
  </Frame>
);

export const Notifications: Story = () => {
  const [c1, c2] = f.today.today;
  const pr = f.today.backlog.find((c) => c.status === "pr_open") ?? f.today.backlog[0]!;
  return (
    <NotificationsPopover
      onClose={() => {}}
      items={[
        { key: "1", activity: "Auto-merge enabled", issueNumber: c1!.issueNumber, title: c1!.title, unread: true },
        { key: "2", activity: `Claimed by ${c2!.claim?.member.login ?? "rohit-codes"}`, issueNumber: c2!.issueNumber, title: c2!.title, unread: false },
        { key: "3", activity: `PR open · #${pr.claim?.prNumber ?? 57}`, issueNumber: pr.issueNumber, title: pr.title, unread: false },
      ]}
    />
  );
};
