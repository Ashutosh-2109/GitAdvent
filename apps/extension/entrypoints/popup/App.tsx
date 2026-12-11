/**
 * Compact mode (toolbar popup): today's challenges, my stars, and the
 * button into Pro mode (the side panel).
 */
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { Avatar, BrandMark, Button, Icon } from "@gitadvent/ui";
import { useApp } from "../../src/hooks/app";
import { setPendingTab } from "../../src/session";
import { Shell } from "../../src/views/Shell";
import { TodayView } from "../../src/views/views";

export function App() {
  // sidePanel.open must run synchronously inside the click (user gesture),
  // so look the window id up ahead of time.
  const [windowId, setWindowId] = useState<number>();
  useEffect(() => {
    void browser.windows.getCurrent().then((w) => setWindowId(w.id));
  }, []);

  /** `tab`: a Pro-mode tab to open on. Its write must finish before the popup closes, or it's lost. */
  const openPro = (tab?: string) => {
    if (windowId === undefined) return;
    void browser.sidePanel.open({ windowId });
    void (tab ? setPendingTab(tab) : Promise.resolve()).finally(() => window.close());
  };

  return (
    <div className="w-[380px]">
      <Shell
        header={<PopupHeader onOpenPro={() => openPro()} />}
        padding="p-3"
        // The create form lives in Pro mode's Manage tab: open the side panel there.
        onCreateLeaderboard={() => openPro("manage")}
      >
        <TodayView compact />
      </Shell>
    </div>
  );
}

function PopupHeader({ onOpenPro }: { onOpenPro: () => void }) {
  const { me } = useApp();
  const m = me.data;
  return (
    <header className="flex items-center gap-2 border-b border-border-strong/60 bg-chrome px-3 py-2">
      <BrandMark size={26} />
      <span className="text-sm font-bold tracking-[-0.3px] text-fg">GitAdvent</span>
      {m && (
        <span className="flex items-center gap-1.5 text-xs font-semibold text-fg">
          <Avatar src={m.member.avatarUrl} login={m.member.login} size={18} ring />
          {m.stars.length}
          <Icon name="star" size={12} className="text-rank-1" />
          {m.streak.current > 0 && (
            <span className="flex items-center gap-0.5 text-streak">
              <Icon name="flame" size={12} />
              {m.streak.current}
            </span>
          )}
        </span>
      )}
      <Button size="sm" variant="secondary" className="ml-auto" onClick={onOpenPro}>
        Pro mode ⇥
      </Button>
    </header>
  );
}
