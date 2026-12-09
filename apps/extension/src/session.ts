/**
 * Session + cross-context sync, backed by chrome.storage (readable from the
 * popup, side panel, background and content scripts alike).
 *
 * `dataVersion` is bumped whenever something changes (a claim, the 60s poll,
 * sign-in). Every view and the content script re-fetch when it changes — one
 * simple mechanism instead of point-to-point messages.
 */
import { storage } from "wxt/utils/storage";
import type { Member } from "@gitadvent/shared";

export type Session = { token: string; member: Member };

const sessionItem = storage.defineItem<Session | null>("local:session", { fallback: null });
const selectedOrgItem = storage.defineItem<string | null>("local:selectedOrg", { fallback: null });
const dataVersionItem = storage.defineItem<number>("session:dataVersion", { fallback: 0 });

export const getSession = () => sessionItem.getValue();
export const setSession = (s: Session | null) => sessionItem.setValue(s);
export const watchSession = (cb: (s: Session | null) => void) => sessionItem.watch(cb);

export const getSelectedOrg = () => selectedOrgItem.getValue();
export const setSelectedOrg = (org: string) => selectedOrgItem.setValue(org);
export const watchSelectedOrg = (cb: (org: string | null) => void) => selectedOrgItem.watch(cb);

export const getDataVersion = () => dataVersionItem.getValue();
export const bumpDataVersion = async () => dataVersionItem.setValue((await dataVersionItem.getValue()) + 1);
export const watchDataVersion = (cb: (v: number) => void) => dataVersionItem.watch(cb);
