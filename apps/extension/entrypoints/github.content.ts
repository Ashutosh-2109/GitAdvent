/**
 * Runs on every github.com page. Highlights GitAdvent challenges on repo issue
 * lists and issue pages, with live countdowns on claimed issues.
 */
import "@gitadvent/ui/github-highlights.css";
import type { ChallengeView } from "@gitadvent/shared";
import { defineContentScript } from "wxt/utils/define-content-script";
import { annotate, clearAnnotations, focusIssue, tickCountdowns } from "../src/github/annotate";
import { parseGithubPage } from "../src/github/selectors";
import { onMessages, sendToBackground, type ContentMessages } from "../src/messaging/protocol";
import { watchDataVersion, watchSession } from "../src/session";

export default defineContentScript({
  matches: ["https://github.com/*"],
  runAt: "document_idle",

  main(ctx) {
    let data: { repo: string; challenges: ChallengeView[]; viewerId: string | null; todayDayNumber: number | null } | null = null;

    const page = () => parseGithubPage(location.href);

    const paint = () => {
      const p = page();
      if (!data || p.kind === "other" || p.repo.toLowerCase() !== data.repo.toLowerCase()) return;
      annotate({ page: p, ...data });
    };

    const load = async () => {
      const p = page();
      if (p.kind === "other") return;
      const res = await sendToBackground("repo/challenges", { repo: p.repo }).catch(() => null);
      clearAnnotations();
      data = res ? { repo: p.repo, challenges: res.challenges, viewerId: res.viewerId, todayDayNumber: res.todayDayNumber } : null;
      paint();
    };

    // GitHub re-renders parts of the page without reloading; repaint (debounced),
    // ignoring mutations inside our own badges (the countdown ticks every second).
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new MutationObserver((records) => {
      if (records.every((r) => (r.target as Element).closest?.("[data-gitadvent-badge]"))) return;
      clearTimeout(timer);
      timer = setTimeout(paint, 250);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    ctx.onInvalidated(() => observer.disconnect());

    ctx.addEventListener(window, "wxt:locationchange", () => void load());
    ctx.setInterval(tickCountdowns, 1000);
    watchDataVersion(() => void load());
    watchSession(() => void load());

    onMessages<ContentMessages>({
      "content/focusIssue": async ({ repo, issueNumber }) => {
        const p = page();
        if (p.kind === "other" || p.repo.toLowerCase() !== repo.toLowerCase()) return false;
        return focusIssue(p, issueNumber);
      },
    });

    void load();
  },
});
