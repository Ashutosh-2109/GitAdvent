/**
 * Shared config for scripts/check-setup.ts and scripts/seed-demo.ts.
 *
 * The demo repo is owned by a personal GitHub account, not an org: the `orgs`
 * row stores that user (github_org_id = user id, login = username).
 * Defaults can be overridden with DEMO_OWNER / DEMO_REPO / DEMO_CLAIMER / DEMO_ISSUE_PLAN.
 */
import type { Difficulty } from "@gitadvent/shared";

export const DEMO_OWNER = process.env.DEMO_OWNER ?? "prayagxplorer";
export const DEMO_REPO = process.env.DEMO_REPO ?? "prayagxplorer/VIT.alumni";
/** GitHub login of the test claimer account, or "none". */
export const DEMO_CLAIMER = process.env.DEMO_CLAIMER ?? "Ashutosh-2109";
/** The line printed by the session that created the demo issues. */
export const DEMO_ISSUE_PLAN =
  process.env.DEMO_ISSUE_PLAN ??
  "repo=prayagxplorer/VIT.alumni  easy=1,2,3,4  medium=5,6,7,8  hard=9,10  season=11,12  demo_tiny=1,2  labeled=1,3,5,7,9";

export const SEASON = {
  name: "Winter Season 2026",
  lengthDays: 10,
  unlockTime: "18:00",
  timezone: "Asia/Kolkata",
  /** starts_on = today (season timezone) minus this many days. */
  startedDaysAgo: 3,
  maxClaimDays: 3,
} as const;

/** Leaderboard filler. Negative ids can never collide with real GitHub users. */
export const GHOSTS = [
  { githubUserId: -1, login: "ghost-aurora" },
  { githubUserId: -2, login: "ghost-nimbus" },
  { githubUserId: -3, login: "ghost-quasar" },
] as const;
/** GitHub's own "ghost" (deleted user) avatar. */
export const GHOST_AVATAR = "https://avatars.githubusercontent.com/u/10137?v=4";

/** The fake local fixture org from packages/db/supabase/seed.sql. */
export const FIXTURE_ORG = { githubOrgId: 900001, login: "vit-chapter" } as const;

export type IssuePlan = {
  repo: string;
  sizes: Map<number, Difficulty>;
  season: number[];
  demoTiny: number[];
  labeled: number[];
  /** Every issue number in the plan, ascending. */
  all: number[];
};

export function parseIssuePlan(line: string): IssuePlan {
  const fields = new Map<string, string>();
  for (const token of line.trim().split(/\s+/)) {
    const eq = token.indexOf("=");
    if (eq > 0) fields.set(token.slice(0, eq), token.slice(eq + 1));
  }
  const nums = (key: string) =>
    (fields.get(key) ?? "")
      .split(",")
      .map((s) => s.trim().replace(/^#/, ""))
      .filter(Boolean)
      .map((s) => {
        const n = Number(s);
        if (!Number.isInteger(n) || n <= 0) throw new Error(`Issue plan: bad issue number "${s}" in ${key}=`);
        return n;
      });

  const repo = fields.get("repo");
  if (!repo || !repo.includes("/")) throw new Error("Issue plan: missing repo=<owner>/<name>");

  const sizes = new Map<number, Difficulty>();
  for (const d of ["easy", "medium", "hard"] as const) for (const n of nums(d)) sizes.set(n, d);
  const season = nums("season");
  const all = [...new Set([...sizes.keys(), ...season])].sort((a, b) => a - b);
  for (const n of season) if (sizes.has(n)) throw new Error(`Issue plan: #${n} is both daily and season`);
  return { repo, sizes, season, demoTiny: nums("demo_tiny"), labeled: nums("labeled"), all };
}

export function splitRepo(fullName: string): { owner: string; repo: string } {
  const [owner, repo] = fullName.split("/") as [string, string];
  return { owner, repo };
}

/** The maintainer's difficulty label, e.g. "difficulty: hard". */
export function difficultyLabel(labels: string[]): Difficulty | null {
  for (const l of labels) {
    const m = /^difficulty:\s*(easy|medium|hard)$/i.exec(l.trim());
    if (m) return m[1]!.toLowerCase() as Difficulty;
  }
  return null;
}
