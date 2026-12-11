import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { Avatar, Button } from "./primitives";

// ---------- Top navigation ----------

export type NavTab<T extends string> = { id: T; label: string; icon: IconName };

/** The pink branch mark in the top-left corner. */
export function BrandMark({ size = 31 }: { size?: number }) {
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-[9px] bg-gradient-to-r from-accent-text to-accent text-accent-fg" style={{ width: size, height: size }}>
      <Icon name="branch" size={Math.round(size * 0.68)} />
    </span>
  );
}

export function TopNav<T extends string>({
  tabs,
  active,
  onChange,
  avatarUrl,
  login,
  unread = 0,
  onBell,
  bellOpen = false,
  onAvatar,
  avatarActive = false,
}: {
  tabs: NavTab<T>[];
  active: T;
  onChange: (id: T) => void;
  avatarUrl?: string;
  login?: string;
  /** Unread notifications: shows the pink dot on the bell. */
  unread?: number;
  onBell?: () => void;
  bellOpen?: boolean;
  /** Clicking the avatar opens the profile (the old Me tab). */
  onAvatar?: () => void;
  /** The profile is the current view: highlights the avatar. */
  avatarActive?: boolean;
}) {
  return (
    <nav className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-border-strong/60 bg-chrome px-[13px] py-2">
      <BrandMark />
      <div role="tablist" className="flex min-w-0 items-center gap-px overflow-x-auto">
        {tabs.map((t) => {
          const selected = t.id === active;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={selected}
              onClick={() => onChange(t.id)}
              className={`flex h-[43px] w-12 shrink-0 flex-col items-center justify-center gap-[3px] rounded-[10px] text-[9.5px] leading-3 transition ${
                selected
                  ? "border border-accent/60 bg-gradient-to-r from-accent/35 to-accent/20 font-semibold text-accent-text"
                  : "font-medium text-fg-muted hover:text-fg"
              }`}
            >
              <Icon name={t.icon} size={15} />
              {t.label}
            </button>
          );
        })}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {onBell && (
          <button
            onClick={onBell}
            aria-label={unread ? `Notifications (${unread} new)` : "Notifications"}
            aria-expanded={bellOpen}
            className={`relative h-7 w-6 rounded-md text-fg-muted transition hover:text-fg ${bellOpen ? "text-fg" : ""}`}
          >
            <Icon name="bell" size={24} height={28} />
            {unread > 0 && <span className="absolute top-[4.5px] right-[1.5px] size-1.5 rounded-full bg-accent-soft ring-1 ring-chrome" />}
          </button>
        )}
        {avatarUrl &&
          login &&
          (onAvatar ? (
            <button
              onClick={onAvatar}
              aria-label="Your profile"
              aria-pressed={avatarActive}
              className={`rounded-full transition ${avatarActive ? "ring-2 ring-accent ring-offset-1 ring-offset-chrome" : "hover:opacity-80"}`}
            >
              <Avatar src={avatarUrl} login={login} size={27} ring />
            </button>
          ) : (
            <Avatar src={avatarUrl} login={login} size={27} ring />
          ))}
      </div>
    </nav>
  );
}

// ---------- Notifications ----------

export type NotificationItem = {
  key: string;
  /** e.g. "Auto-merge enabled", "Claimed by rohit-codes", "PR open · #57". */
  activity: string;
  issueNumber: number;
  title: string;
  unread: boolean;
};

export function NotificationsPopover({ items, onClose, onOpen }: { items: NotificationItem[]; onClose: () => void; onOpen?: (item: NotificationItem) => void }) {
  const unread = items.filter((i) => i.unread).length;
  return (
    <div className="flex w-[332px] max-w-full flex-col gap-3.5 rounded-[20px] border border-border bg-chrome p-3 shadow-[0_3px_4px_rgb(0_0_0/0.22),0_12px_15px_rgb(0_0_0/0.46)]">
      <div className="flex items-center gap-2 px-1 py-0.5">
        <div className="flex flex-1 items-center gap-2">
          <h2 className="text-lg leading-6 font-bold tracking-[-0.35px] text-fg">Notifications</h2>
          {unread > 0 && <span className="rounded-full bg-accent-surface px-[7px] py-[3px] text-[10px] leading-[14px] font-semibold text-accent">{unread} new</span>}
        </div>
        <Button variant="secondary" size="sm" className="text-fg" onClick={onClose}>
          Close
        </Button>
      </div>
      {items.length === 0 ? (
        <p className="px-1 pb-2 text-xs text-fg-muted">Nothing new on the challenges right now.</p>
      ) : (
        <ul className="flex max-h-[360px] flex-col gap-2 overflow-y-auto">
          {items.map((n) => (
            <li key={n.key}>
              <button
                onClick={() => onOpen?.(n)}
                className={`flex w-full flex-col gap-1 rounded-[13px] border px-3 py-2.5 text-left shadow-[0_2px_5px_rgb(0_0_0/0.28)] transition hover:brightness-110 ${
                  n.unread ? "border-border-strong bg-accent-surface" : "border-border bg-surface"
                }`}
              >
                <span className="flex w-full items-center gap-2 text-[11px] leading-4">
                  <span className={`flex flex-1 items-center gap-1.5 font-medium ${n.unread ? "text-accent" : "text-fg-muted"}`}>
                    {n.unread && <span className="size-1.5 rounded-full bg-accent" />}
                    {n.activity}
                  </span>
                  <span className="font-semibold text-fg-muted">#{n.issueNumber}</span>
                </span>
                <span className="text-[13px] leading-[19px] font-semibold text-fg">{n.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Positions a popover under the top navigation, right-aligned. */
export function PopoverAnchor({ open, children }: { open: boolean; children: ReactNode }) {
  if (!open) return null;
  return <div className="fixed top-[64px] right-3 z-30 max-w-[calc(100%-24px)]">{children}</div>;
}
