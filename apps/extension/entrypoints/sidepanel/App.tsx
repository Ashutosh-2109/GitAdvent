/**
 * Pro mode (Chrome side panel). Chrome docks it on the right and GitHub
 * resizes to the left; clicking an issue here drives the GitHub tab.
 */
import { useState } from "react";
import { Tabs } from "@gitadvent/ui";
import { useApp } from "../../src/hooks/app";
import { Shell } from "../../src/views/Shell";
import { CalendarView, LeaderboardView, ManageView, MeView, SeasonIssuesView, TodayView } from "../../src/views/views";

type Tab = "today" | "season" | "calendar" | "leaderboard" | "me" | "manage";

export function App() {
  return (
    <Shell>
      <ProMode />
    </Shell>
  );
}

function ProMode() {
  const { isMaintainer, org } = useApp();
  const [tab, setTab] = useState<Tab>("today");
  const tabs: { id: Tab; label: string }[] = [
    { id: "today", label: "Today" },
    { id: "season", label: "Season" },
    { id: "calendar", label: "Calendar" },
    { id: "leaderboard", label: "Board" },
    { id: "me", label: "Me" },
    ...(isMaintainer ? [{ id: "manage" as const, label: "Manage" }] : []),
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h1 className="font-bold">🎄 GitAdvent</h1>
        {org && <span className="text-xs text-fg-muted">{org}</span>}
      </div>
      <Tabs tabs={tabs} active={tab} onChange={setTab} />
      {tab === "today" && <TodayView />}
      {tab === "season" && <SeasonIssuesView />}
      {tab === "calendar" && <CalendarView />}
      {tab === "leaderboard" && <LeaderboardView />}
      {tab === "me" && <MeView />}
      {tab === "manage" && isMaintainer && <ManageView />}
    </div>
  );
}
