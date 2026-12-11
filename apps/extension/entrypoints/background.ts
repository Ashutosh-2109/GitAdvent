/**
 * Background service worker.
 * - GitHub sign-in (must run here: the popup closes when the auth window opens)
 * - Serves the content script's data requests (content scripts can't call our API)
 * - Moves the GitHub tab when the side panel asks (open issue + highlight)
 * - 60s poll: bumps dataVersion so every open view refreshes countdowns/claims
 */
import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { api, isMock } from "../src/api/client";
import { onMessages, sendToTab, type BackgroundMessages } from "../src/messaging/protocol";
import { bumpDataVersion, clearCache, getSession, setSession } from "../src/session";

const POLL_ALARM = "gitadvent-poll";

async function signIn(): Promise<BackgroundMessages["auth/signIn"]["res"]> {
  try {
    let code = "mock-code";
    if (!isMock) {
      const clientId = import.meta.env.VITE_GITHUB_CLIENT_ID;
      if (!clientId) return { ok: false, error: "VITE_GITHUB_CLIENT_ID is not set" };
      const state = crypto.randomUUID();
      const redirectUri = browser.identity.getRedirectURL();
      const url = new URL("https://github.com/login/oauth/authorize");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("state", state);
      const result = await browser.identity.launchWebAuthFlow({ url: url.toString(), interactive: true });
      const params = new URL(result ?? "").searchParams;
      if (params.get("state") !== state) return { ok: false, error: "Sign-in state mismatch, try again" };
      code = params.get("code") ?? "";
      if (!code) return { ok: false, error: params.get("error_description") ?? "GitHub sign-in was cancelled" };
    }
    const { token, member } = await api.exchange(code);
    await clearCache();
    await setSession({ token, member });
    await bumpDataVersion();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

async function activeGithubTab() {
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

export default defineBackground(() => {
  browser.alarms.create(POLL_ALARM, { periodInMinutes: 1 });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === POLL_ALARM) void bumpDataVersion();
  });

  onMessages<BackgroundMessages>({
    "auth/signIn": signIn,
    "auth/signOut": async () => {
      await clearCache();
      await setSession(null);
      await bumpDataVersion();
    },
    "repo/challenges": async ({ repo }) => {
      const session = await getSession();
      if (!session && !isMock) return null;
      const res = await api.repoChallenges(repo);
      return { ...res, viewerId: session?.member.id ?? null };
    },
    "tab/openIssue": async ({ url, repo, issueNumber }) => {
      const tab = await activeGithubTab();
      if (!tab?.id) {
        await browser.tabs.create({ url });
        return;
      }
      // Already on the issue or its repo's issue list? Just highlight it.
      const here = tab.url ?? "";
      const onIssue = here.split(/[?#]/)[0] === url;
      const onList = here.startsWith(`https://github.com/${repo}/issues`) && !/\/issues\/\d+/.test(here);
      if (onIssue || onList) {
        const found = await sendToTab(tab.id, "content/focusIssue", { repo, issueNumber }).catch(() => false);
        if (found) return;
      }
      await browser.tabs.update(tab.id, { url });
    },
  });
});
