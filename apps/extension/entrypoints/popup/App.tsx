/**
 * Compact mode (toolbar popup): today's challenges, my stars, and the
 * button into Pro mode (the side panel).
 */
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { Avatar, Button, StarIcon } from "@gitadvent/ui";
import { useApp } from "../../src/hooks/app";
import { Shell } from "../../src/views/Shell";
import { TodayView } from "../../src/views/views";

export function App() {
  // sidePanel.open must run synchronously inside the click (user gesture),
  // so look the window id up ahead of time.
  const [windowId, setWindowId] = useState<number>();
  useEffect(() => {
    void browser.windows.getCurrent().then((w) => setWindowId(w.id));
  }, []);

  const openPro = () => {
    if (windowId === undefined) return;
    void browser.sidePanel.open({ windowId });
    window.close();
  };

  return (
    <div className="w-[360px]">
      <Shell header={<PopupHeader onOpenPro={openPro} />}>
        <TodayView compact />
      </Shell>
    </div>
  );
}

function PopupHeader({ onOpenPro }: { onOpenPro: () => void }) {
  const { me } = useApp();
  const m = me.data;
  return (
    <header className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2">
      <span className="font-bold">🎄 GitAdvent</span>
      {m && (
        <span className="flex items-center gap-1 text-xs text-fg-muted">
          <Avatar src={m.member.avatarUrl} login={m.member.login} size={16} />
          {m.stars.length}
          <StarIcon track="medium" kind="pr" size={12} />
          {m.streak.current > 0 && <span>· 🔥{m.streak.current}</span>}
        </span>
      )}
      <Button size="sm" variant="secondary" className="ml-auto" onClick={onOpenPro}>
        Pro mode ⇥
      </Button>
    </header>
  );
}
