/**
 * Fallback parser for GitHub closing keywords ("Closes #12", "fixes owner/repo#3",
 * "resolves https://github.com/owner/repo/issues/9"). The webhook handler prefers
 * GraphQL `closingIssuesReferences`; this covers payload-only paths and tests.
 */
const KEYWORD = String.raw`(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)`;
const REF = String.raw`(?:https?://github\.com/([\w.-]+/[\w.-]+)/issues/(\d+)|([\w.-]+/[\w.-]+)?#(\d+))`;
const PATTERN = new RegExp(String.raw`\b${KEYWORD}:?\s+${REF}`, "gi");

/** Issue numbers in `repo` ("owner/name") that `body` says it closes. */
export function parseClosingRefs(body: string | null | undefined, repo: string): number[] {
  if (!body) return [];
  const target = repo.toLowerCase();
  const found = new Set<number>();
  for (const m of body.matchAll(PATTERN)) {
    const refRepo = (m[1] ?? m[3] ?? repo).toLowerCase();
    const num = Number(m[2] ?? m[4]);
    if (refRepo === target && Number.isInteger(num)) found.add(num);
  }
  return [...found];
}
