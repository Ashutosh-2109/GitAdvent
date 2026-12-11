/**
 * Session + cross-context sync, backed by chrome.storage (readable from the
 * popup, side panel, background and content scripts alike).
 *
 * `dataVersion` is bumped whenever something changes (a claim, the 60s poll,
 * sign-in). Every view and the content script re-fetch when it changes — one
 * simple mechanism instead of point-to-point messages.
 */
import { browser } from "wxt/browser";
import { storage } from "wxt/utils/storage";
import type { Member } from "@gitadvent/shared";

export type Session = { token: string; member: Member };

const sessionItem = storage.defineItem<Session | null>("local:session", { fallback: null });
const selectedOrgItem = storage.defineItem<string | null>("local:selectedOrg", { fallback: null });
const dataVersionItem = storage.defineItem<number>("session:dataVersion", { fallback: 0 });
/** A Pro-mode tab to open next (e.g. the popup's "Create a leaderboard" → Manage). Consumed by the side panel. */
const pendingTabItem = storage.defineItem<string | null>("session:pendingTab", { fallback: null });
/** Notification keys the member has already seen (see hooks/notifications.ts). */
const seenNotificationsItem = storage.defineItem<string[]>("local:seenNotifications", { fallback: [] });

export const getSession = () => sessionItem.getValue();
export const setSession = (s: Session | null) => sessionItem.setValue(s);
export const watchSession = (cb: (s: Session | null) => void) => sessionItem.watch(cb);

export const getSelectedOrg = () => selectedOrgItem.getValue();
export const setSelectedOrg = (org: string) => selectedOrgItem.setValue(org);
export const watchSelectedOrg = (cb: (org: string | null) => void) => selectedOrgItem.watch(cb);

export const getDataVersion = () => dataVersionItem.getValue();
export const bumpDataVersion = async () => dataVersionItem.setValue((await dataVersionItem.getValue()) + 1);
export const watchDataVersion = (cb: (v: number) => void) => dataVersionItem.watch(cb);

export const getPendingTab = () => pendingTabItem.getValue();
export const setPendingTab = (tab: string | null) => pendingTabItem.setValue(tab);
export const watchPendingTab = (cb: (tab: string | null) => void) => pendingTabItem.watch(cb);

export const getSeenNotifications = () => seenNotificationsItem.getValue();
export const setSeenNotifications = (keys: string[]) => seenNotificationsItem.setValue(keys);
export const watchSeenNotifications = (cb: (keys: string[]) => void) => seenNotificationsItem.watch(cb);

/**
 * Last good API response per view ("me", "today:<org>", …), so the popup and
 * side panel paint instantly and refresh in the background. Cleared on
 * sign-in/out so one account never sees another's data.
 */
type CacheEntry<T> = { value: T; savedAt: number };
const CACHE_PREFIX = "cache:";
export const readCache = <T>(key: string) => storage.getItem<CacheEntry<T>>(`local:${CACHE_PREFIX}${key}`);
export const writeCache = <T>(key: string, value: T) => storage.setItem<CacheEntry<T>>(`local:${CACHE_PREFIX}${key}`, { value, savedAt: Date.now() });
export async function clearCache() {
  const all = await browser.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith(CACHE_PREFIX));
  if (keys.length) await browser.storage.local.remove(keys);
}
