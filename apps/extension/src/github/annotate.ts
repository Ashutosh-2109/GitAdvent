/**
 * Paints GitAdvent state onto GitHub pages: a colored highlight (via the
 * data-gitadvent-state attribute, styled by @gitadvent/ui/github-highlights.css)
 * and a badge with a live countdown next to the issue title.
 * Idempotent — safe to call on every DOM mutation.
 */
import { HIGHLIGHT_LABEL, formatRemaining, highlightState, type ChallengeView, type HighlightState } from "@gitadvent/shared";
import { SELECTORS, closestOf, findIssueLinks, queryFirst, type GithubPage } from "./selectors";

export type AnnotateInput = {
  page: GithubPage;
  challenges: ChallengeView[];
  viewerId: string | null;
  todayDayNumber: number | null;
};

const STATE_ATTR = "data-gitadvent-state";
const BADGE_ATTR = "data-gitadvent-badge";

function badgeText(state: HighlightState) {
  return `🎄 ${HIGHLIGHT_LABEL[state]}`;
}

function countdownTarget(c: ChallengeView, state: HighlightState): string | null {
  if (state !== "claimed_by_me" && state !== "claimed_by_other") return null;
  return c.claim?.expiresAt ?? null;
}

function setState(el: HTMLElement, state: HighlightState) {
  if (el.getAttribute(STATE_ATTR) !== state) el.setAttribute(STATE_ATTR, state);
}

/** Insert or update the badge right after `anchor`. */
function upsertBadge(anchor: HTMLElement, state: HighlightState, until: string | null) {
  let badge = anchor.nextElementSibling as HTMLElement | null;
  if (!badge?.hasAttribute(BADGE_ATTR)) {
    badge = document.createElement("span");
    badge.className = "gitadvent-badge";
    badge.setAttribute(BADGE_ATTR, "");
    anchor.insertAdjacentElement("afterend", badge);
  }
  const key = `${state}|${until ?? ""}`;
  if (badge.dataset.key === key) return;
  badge.dataset.key = key;
  badge.setAttribute(STATE_ATTR, state); // gives the badge its color too
  badge.textContent = badgeText(state);
  if (until) {
    const time = document.createElement("time");
    time.dateTime = until;
    time.dataset.until = until;
    time.textContent = formatRemaining(Date.parse(until) - Date.now());
    badge.append(" ⏳ ", time);
  }
}

export function annotate({ page, challenges, viewerId, todayDayNumber }: AnnotateInput) {
  const now = new Date();
  const byNumber = new Map(challenges.map((c) => [c.issueNumber, c]));
  const stateOf = (c: ChallengeView) => highlightState(c, viewerId, todayDayNumber, now);

  if (page.kind === "issue") {
    const c = byNumber.get(page.issueNumber);
    const state = c && stateOf(c);
    const header = queryFirst(SELECTORS.issueHeader);
    const title = queryFirst(SELECTORS.issueTitle);
    if (!c || !state || !header || !title) return;
    setState(header, state);
    upsertBadge(title, state, countdownTarget(c, state));
  }

  if (page.kind === "issueList") {
    for (const [n, links] of findIssueLinks(page.repo)) {
      const c = byNumber.get(n);
      const state = c && stateOf(c);
      if (!c || !state) continue;
      const title = links[0]!;
      const row = closestOf(title, SELECTORS.issueRow);
      if (row) setState(row, state);
      upsertBadge(title, state, countdownTarget(c, state));
    }
  }
}

/** Remove everything we added (sign-out, or the challenge list changed). */
export function clearAnnotations() {
  document.querySelectorAll(`[${BADGE_ATTR}]`).forEach((b) => b.remove());
  document.querySelectorAll(`[${STATE_ATTR}]`).forEach((el) => el.removeAttribute(STATE_ATTR));
}

/** Tick every visible countdown. Called once a second. */
export function tickCountdowns() {
  document.querySelectorAll<HTMLElement>(`[${BADGE_ATTR}] time[data-until]`).forEach((t) => {
    const text = formatRemaining(Date.parse(t.dataset.until!) - Date.now());
    if (t.textContent !== text) t.textContent = text;
  });
}

/** Scroll to an issue and pulse its highlight. Returns false if not on screen. */
export function focusIssue(page: GithubPage, issueNumber: number): boolean {
  let target: HTMLElement | null = null;
  if (page.kind === "issue" && page.issueNumber === issueNumber) target = queryFirst(SELECTORS.issueHeader);
  if (page.kind === "issueList") {
    const link = findIssueLinks(page.repo).get(issueNumber)?.[0];
    target = link ? (closestOf(link, SELECTORS.issueRow) ?? link) : null;
  }
  if (!target) return false;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.setAttribute("data-gitadvent-focus", "");
  setTimeout(() => target.removeAttribute("data-gitadvent-focus"), 2600);
  return true;
}
