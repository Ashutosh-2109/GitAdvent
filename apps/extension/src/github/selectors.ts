/**
 * EVERY GitHub DOM selector lives here. GitHub changes its markup often; when
 * highlighting breaks, this is the only file that should need fixing.
 * Each list is tried in order — put the most specific selector first.
 */
export const SELECTORS = {
  /** Issue page: the title text. */
  issueTitle: ['[data-testid="issue-title"]', "bdi.js-issue-title", ".gh-header-title bdi", "main h1 bdi", "main h1"],
  /** Issue page: header block that gets the state highlight. */
  issueHeader: ['[data-testid="issue-header"]', "#partial-discussion-header", ".gh-header", "main h1"],
  /** Issue list: a row's container, found by walking up from its title link. */
  issueRow: ['[role="listitem"]', '[data-testid="list-row"]', ".js-issue-row", "li"],
  /** Where to look for issue title links on list pages. */
  listRoot: ["main", "#js-repo-pjax-container", "body"],
} as const;

export function queryFirst(selectors: readonly string[], root: ParentNode = document): HTMLElement | null {
  for (const s of selectors) {
    const el = root.querySelector<HTMLElement>(s);
    if (el) return el;
  }
  return null;
}

export function closestOf(el: Element, selectors: readonly string[]): HTMLElement | null {
  for (const s of selectors) {
    const match = el.closest<HTMLElement>(s);
    if (match) return match;
  }
  return null;
}

export type GithubPage =
  | { kind: "issue"; repo: string; issueNumber: number }
  | { kind: "issueList"; repo: string }
  | { kind: "other" };

/** Parse a github.com URL into the page types we annotate. */
export function parseGithubPage(url: string): GithubPage {
  const { pathname } = new URL(url);
  const issue = pathname.match(/^\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)\/?$/);
  if (issue) return { kind: "issue", repo: issue[1]!, issueNumber: Number(issue[2]) };
  const list = pathname.match(/^\/([\w.-]+\/[\w.-]+)\/issues\/?$/);
  if (list) return { kind: "issueList", repo: list[1]! };
  return { kind: "other" };
}

/** Title links on an issue list page, keyed by issue number. */
export function findIssueLinks(repo: string): Map<number, HTMLAnchorElement[]> {
  const root = queryFirst(SELECTORS.listRoot) ?? document.body;
  const pattern = new RegExp(`^/${repo.replace(/[.]/g, "\\.")}/issues/(\\d+)/?$`, "i");
  const out = new Map<number, HTMLAnchorElement[]>();
  for (const a of root.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    if (a.closest("[data-gitadvent-badge]") || !a.textContent?.trim()) continue;
    const m = new URL(a.href, location.origin).pathname.match(pattern);
    if (!m || a.hash) continue;
    const n = Number(m[1]);
    out.set(n, [...(out.get(n) ?? []), a]);
  }
  return out;
}
