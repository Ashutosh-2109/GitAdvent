/**
 * Notifications for the bell in Pro mode. There's no notifications API:
 * they're derived from the season's challenges (claims, PRs, auto-merge,
 * merges by other members) and "new" means the key hasn't been seen yet.
 * Seen keys live in chrome.storage so the popup and side panel agree.
 */
import { useEffect, useState } from "react";
import { isClaimLive, type ChallengeView } from "@gitadvent/shared";
import type { NotificationItem } from "@gitadvent/ui";
import { getSeenNotifications, setSeenNotifications, watchSeenNotifications } from "../session";

const MAX_ITEMS = 20;
/** Keep the seen list bounded; old keys belong to challenges long gone. */
const MAX_SEEN = 200;

type Event = Omit<NotificationItem, "unread">;

export function notificationEvents(challenges: ChallengeView[], viewerId: string | null, now: Date): Event[] {
  const events: Event[] = [];
  for (const c of challenges) {
    const base = { issueNumber: c.issueNumber, title: c.title };
    const claim = c.claim;
    if (c.status === "merged") {
      events.push({ ...base, key: `${c.id}:merged`, activity: claim?.prNumber ? `Merged · #${claim.prNumber}` : "Merged" });
    } else if (c.status === "pr_open" && claim) {
      events.push({ ...base, key: `${c.id}:pr:${claim.prNumber ?? claim.id}`, activity: claim.prNumber ? `PR open · #${claim.prNumber}` : "PR open" });
    } else if (claim && isClaimLive(claim, now) && claim.member.id !== viewerId) {
      events.push({ ...base, key: `${c.id}:claim:${claim.id}`, activity: `Claimed by ${claim.member.login}` });
    }
    if (c.autoMerge && c.status !== "merged") {
      events.push({ ...base, key: `${c.id}:automerge`, activity: "Auto-merge enabled" });
    }
  }
  return events;
}

export function useNotifications(challenges: ChallengeView[], viewerId: string | null) {
  const [seen, setSeen] = useState<string[] | null>(null);

  useEffect(() => {
    void getSeenNotifications().then(setSeen);
    return watchSeenNotifications(setSeen);
  }, []);

  const seenSet = new Set(seen ?? []);
  const items: NotificationItem[] = notificationEvents(challenges, viewerId, new Date())
    .map((e) => ({ ...e, unread: seen !== null && !seenSet.has(e.key) }))
    .sort((a, b) => Number(b.unread) - Number(a.unread))
    .slice(0, MAX_ITEMS);

  const markAllSeen = () => {
    const keys = [...new Set([...items.map((i) => i.key), ...(seen ?? [])])].slice(0, MAX_SEEN);
    void setSeenNotifications(keys);
  };

  return { items, unread: items.filter((i) => i.unread).length, markAllSeen };
}
