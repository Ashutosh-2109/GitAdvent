/**
 * Pro mode (Chrome side panel). Chrome docks it on the right and GitHub
 * resizes to the left; clicking an issue here drives the GitHub tab.
 */
import { useEffect, useState } from "react";
import { NotificationsPopover, PopoverAnchor, TopNav, type NavTab } from "@gitadvent/ui";
import { openIssue, useApp } from "../../src/hooks/app";
import { useNotifications } from "../../src/hooks/notifications";
import { getPendingTab, setPendingTab, watchPendingTab } from "../../src/session";
import { Shell } from "../../src/views/Shell";
import { CalendarView, LeaderboardView, ManageView, MeView, SeasonIssuesView, TodayView, useActiveSeason } from "../../src/views/views";

type Tab = "today" | "season" | "calendar" | "leaderboard" | "me" | "manage";

export function App() {
  const [tab, setTab] = useState<Tab>("today");
  // Onboarding's "Create a leaderboard" (here or from the popup) skips onboarding and opens Manage.
  const [creating, setCreating] = useState(false);
  const openCreate = () => {
    setCreating(true);
    setTab("manage");
  };

  useEffect(() => {
    const take = (pending: string | null) => {
      if (pending !== "manage") return;
      void setPendingTab(null);
      setCreating(true);
      setTab("manage");
    };
    // Watch first, then read: a write landing in between is still seen.
    const unwatch = watchPendingTab(take);
    void getPendingTab().then(take);
    return unwatch;
  }, []);

  return (
    <Shell header={<ProNav tab={tab} onTab={setTab} />} onCreateLeaderboard={openCreate} skipOnboarding={creating}>
      <ProMode tab={tab} />
    </Shell>
  );
}

function ProNav({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  const { isMaintainer, me } = useApp();
  const today = useActiveSeason();
  const [open, setOpen] = useState(false);
  const challenges = today.data ? [...today.data.today, ...today.data.backlog, ...today.data.seasonIssues] : [];
  const notifications = useNotifications(challenges, me.data?.member.id ?? null);

  const tabs: NavTab<Tab>[] = [
    { id: "today", label: "Today", icon: "home" },
    { id: "season", label: "Season", icon: "trophy" },
    { id: "calendar", label: "Calendar", icon: "calendar" },
    { id: "leaderboard", label: "Board", icon: "board" },
    ...(isMaintainer ? [{ id: "manage" as const, label: "Manage", icon: "gear" as const }] : []),
  ];

  const close = () => {
    setOpen(false);
    notifications.markAllSeen();
  };

  return (
    <>
      <TopNav
        tabs={tabs}
        active={tab}
        onChange={onTab}
        avatarUrl={me.data?.member.avatarUrl}
        login={me.data?.member.login}
        unread={notifications.unread}
        bellOpen={open}
        onBell={() => (open ? close() : setOpen(true))}
        onAvatar={() => onTab("me")}
        avatarActive={tab === "me"}
      />
      <PopoverAnchor open={open}>
        <NotificationsPopover
          items={notifications.items}
          onClose={close}
          onOpen={(n) => {
            const c = challenges.find((x) => n.key.startsWith(`${x.id}:`));
            if (c) openIssue(c);
          }}
        />
      </PopoverAnchor>
    </>
  );
}

function ProMode({ tab }: { tab: Tab }) {
  const { isMaintainer } = useApp();
  return (
    <>
      {tab === "today" && <TodayView />}
      {tab === "season" && <SeasonIssuesView />}
      {tab === "calendar" && <CalendarView />}
      {tab === "leaderboard" && <LeaderboardView />}
      {tab === "me" && <MeView />}
      {tab === "manage" && (isMaintainer ? <ManageView /> : <TodayView />)}
    </>
  );
}
