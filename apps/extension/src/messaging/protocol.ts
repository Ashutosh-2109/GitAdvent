/**
 * Typed messages between extension contexts.
 *
 *   popup / side panel ──► background ──► content script (github.com tab)
 *
 * Add a message: add it to the map below, then handle it in
 * entrypoints/background.ts (or github.content.ts for ContentMessages).
 */
import { browser } from "wxt/browser";
import type { RepoChallengesResponse } from "@gitadvent/shared";

/** Handled by the background service worker. */
export type BackgroundMessages = {
  "auth/signIn": { req: void; res: { ok: true } | { ok: false; error: string } };
  "auth/signOut": { req: void; res: void };
  /** Content script asks for this repo's challenges (it can't call our API directly). */
  "repo/challenges": { req: { repo: string }; res: (RepoChallengesResponse & { viewerId: string | null }) | null };
  /** Open a URL in the active GitHub tab, then highlight the issue. */
  "tab/openIssue": { req: { url: string; repo: string; issueNumber: number }; res: void };
};

/** Handled by the content script in each github.com tab. */
export type ContentMessages = {
  "content/focusIssue": { req: { repo: string; issueNumber: number }; res: boolean };
};

type Envelope<M, K extends keyof M> = { type: K; data: M[K] extends { req: infer R } ? R : never };

export function sendToBackground<K extends keyof BackgroundMessages>(
  type: K,
  ...data: BackgroundMessages[K]["req"] extends void ? [] : [BackgroundMessages[K]["req"]]
): Promise<BackgroundMessages[K]["res"]> {
  return browser.runtime.sendMessage({ type, data: data[0] });
}

export function sendToTab<K extends keyof ContentMessages>(
  tabId: number,
  type: K,
  data: ContentMessages[K]["req"],
): Promise<ContentMessages[K]["res"]> {
  return browser.tabs.sendMessage(tabId, { type, data });
}

type Handlers<M> = { [K in keyof M]?: (data: Envelope<M, K>["data"]) => Promise<M[K] extends { res: infer R } ? R : never> };

/** Register handlers; unknown message types are ignored so contexts can coexist. */
export function onMessages<M>(handlers: Handlers<M>) {
  browser.runtime.onMessage.addListener((msg: { type?: string; data?: unknown }, _sender, sendResponse) => {
    const handler = msg?.type ? (handlers as Record<string, ((d: unknown) => Promise<unknown>) | undefined>)[msg.type] : undefined;
    if (!handler) return false;
    handler(msg.data).then(sendResponse, (e: Error) => {
      console.error(`[gitadvent] ${msg.type} failed`, e);
      sendResponse(null);
    });
    return true; // async response
  });
}
