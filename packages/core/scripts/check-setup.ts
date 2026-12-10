/**
 * M0 "Step 1" setup check: env, GitHub App, Supabase, demo repo and issue plan.
 * Prints names and ids only, never secret values.
 *
 *   pnpm check:setup
 */
import { createPrivateKey } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { App } from "@octokit/app";
import { db } from "../src/db";
import { env } from "../src/env";
import { installationOctokit } from "../src/github/app";
import { DEMO_CLAIMER, DEMO_ISSUE_PLAN, DEMO_OWNER, DEMO_REPO, parseIssuePlan, splitRepo } from "./demo-config";

const ROOT = resolve(import.meta.dirname, "../../..");

let failed = false;
const ok = (msg: string) => console.log(`✅ ${msg}`);
const warn = (msg: string, hint: string) => console.log(`⚠️  ${msg}\n     → ${hint}`);
function fail(msg: string, hint: string) {
  failed = true;
  console.log(`❌ ${msg}\n     → ${hint}`);
}
/** Checks 1–5 are prerequisites for everything after them. */
function stopIfFailed(step: number) {
  if (!failed) return;
  console.log(`\nStopped after check ${step}. Fix the ❌ above and re-run pnpm check:setup.`);
  process.exit(1);
}
const errMsg = (e: unknown) => {
  const err = e as { status?: number; message?: string };
  return err.status ? `HTTP ${err.status}: ${err.message ?? ""}` : String(err?.message ?? e);
};

const { owner, repo } = splitRepo(DEMO_REPO);

// 1. Every var in .env.example is set.
console.log("1. Environment variables");
const names = readFileSync(resolve(ROOT, ".env.example"), "utf8")
  .split("\n")
  .map((l) => /^([A-Z0-9_]+)=/.exec(l.trim())?.[1])
  .filter((n): n is string => Boolean(n));
for (const name of names) {
  if (process.env[name]?.trim()) ok(name);
  else fail(`${name} is not set`, `add ${name}=… to the root .env (template: .env.example)`);
}
stopIfFailed(1);

// 2. The App private key parses as RSA.
console.log("\n2. GitHub App private key");
try {
  const key = createPrivateKey(env.githubPrivateKey());
  if (key.asymmetricKeyType !== "rsa") throw new Error(`key type is ${key.asymmetricKeyType}`);
  ok(`GITHUB_APP_PRIVATE_KEY is a valid RSA private key (${key.asymmetricKeyDetails?.modulusLength ?? "?"} bits)`);
} catch (e) {
  fail(
    `GITHUB_APP_PRIVATE_KEY does not parse as an RSA private key (${errMsg(e)})`,
    'paste the whole .pem on one line in double quotes with \\n between lines, incl. "-----BEGIN RSA PRIVATE KEY-----"',
  );
}
stopIfFailed(2);

// 3. Supabase is reachable with the service role and every migration table exists.
console.log("\n3. Supabase");
const migrationsDir = resolve(ROOT, "packages/db/supabase/migrations");
const migrationSql = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(resolve(migrationsDir, f), "utf8"))
  .join("\n");
const relations = [...migrationSql.matchAll(/create (?:table|(?:or replace )?view) public\.(\w+)/g)].map((m) => m[1]!);
const supabaseUrl = new URL(env.supabaseUrl());
if (supabaseUrl.pathname.replace(/\/+$/, "") !== "") {
  fail(
    `SUPABASE_URL has a path (${supabaseUrl.pathname}); supabase-js appends /rest/v1 itself`,
    `set SUPABASE_URL to just ${supabaseUrl.origin} in the root .env`,
  );
}
stopIfFailed(3);
for (const rel of relations) {
  // A real GET (not HEAD): HEAD responses have no body, so gateway errors would read as success.
  const { error, count, status } = await db()
    .from(rel as "orgs")
    .select("*", { count: "exact" })
    .limit(1);
  if (error || status >= 400) {
    fail(
      `${rel}: ${error?.message || error?.code || `HTTP ${status}`}`,
      "check SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY, and that every migration in packages/db/supabase/migrations is applied",
    );
  } else ok(`${rel} (${count ?? 0} rows)`);
}
stopIfFailed(3);

// 4. App JWT works and the App is installed on the owner account.
console.log("\n4. GitHub App");
const app = new App({ appId: env.githubAppId(), privateKey: env.githubPrivateKey() });
let installationId = 0;
try {
  const { data } = await app.octokit.request("GET /app");
  ok(`App JWT works: ${data?.slug ?? data?.name} (id ${data?.id})`);
} catch (e) {
  fail(`GET /app failed (${errMsg(e)})`, "GITHUB_APP_ID must be the numeric App ID and the key must belong to that App");
}
stopIfFailed(4);
try {
  const { data } = await app.octokit.request("GET /users/{username}/installation", { username: owner });
  installationId = data.id;
  ok(`installed on ${owner} (installation ${data.id}, repos: ${data.repository_selection})`);
} catch (e) {
  fail(
    `no installation for ${owner} (${errMsg(e)})`,
    `install the App on ${DEMO_REPO}: App settings → Install App → ${owner} → Only select repositories`,
  );
}
stopIfFailed(4);

// 5. An installation token can be minted and the repo is reachable with it.
console.log("\n5. Installation token");
let gh: Awaited<ReturnType<typeof installationOctokit>> | undefined;
try {
  gh = await installationOctokit(installationId);
  const { data } = await gh.request("GET /repos/{owner}/{repo}", { owner, repo });
  ok(`token minted; ${data.full_name} is accessible (id ${data.id}, ${data.private ? "private" : "public"})`);
} catch (e) {
  fail(
    `${DEMO_REPO} not accessible with the installation token (${errMsg(e)})`,
    `add ${DEMO_REPO} to the installation's selected repositories, and grant Issues + Pull requests + Metadata permissions`,
  );
}
stopIfFailed(5);
const octokit = gh!;

// 6. Owner is a repo admin; the claimer account exists.
console.log("\n6. Accounts");
try {
  const { data } = await octokit.request("GET /repos/{owner}/{repo}/collaborators/{username}/permission", {
    owner,
    repo,
    username: owner,
  });
  if (data.permission === "admin") ok(`${owner} has admin on ${DEMO_REPO} (maintainer)`);
  else fail(`${owner} has "${data.permission}" on ${DEMO_REPO}`, "the maintainer needs admin permission on the repo");
} catch (e) {
  fail(`could not read ${owner}'s permission (${errMsg(e)})`, "the App needs the Metadata (read) repository permission");
}
if (DEMO_CLAIMER === "none") {
  ok("claimer: none (skipped)");
} else {
  try {
    const { data } = await octokit.request("GET /users/{username}", { username: DEMO_CLAIMER });
    ok(`claimer ${data.login} exists on GitHub (id ${data.id})`);
  } catch (e) {
    fail(`claimer ${DEMO_CLAIMER} not found (${errMsg(e)})`, "fix DEMO_CLAIMER in scripts/demo-config.ts, or set it to none");
  }
}

// 7. Every issue in the plan exists and is open.
console.log("\n7. Issue plan");
const plan = parseIssuePlan(DEMO_ISSUE_PLAN);
if (plan.repo.toLowerCase() !== DEMO_REPO.toLowerCase()) {
  fail(`issue plan is for ${plan.repo}, not ${DEMO_REPO}`, "paste the plan line for the demo repo into DEMO_ISSUE_PLAN");
}
for (const n of plan.all) {
  try {
    const { data } = await octokit.request("GET /repos/{owner}/{repo}/issues/{issue_number}", {
      owner,
      repo,
      issue_number: n,
    });
    if (data.pull_request) warn(`#${n} is a pull request, not an issue`, "pick a different issue number in the plan");
    else if (data.state !== "open") warn(`#${n} is ${data.state}: ${data.title}`, `reopen #${n} or drop it from the plan`);
    else ok(`#${n} open: ${data.title}`);
  } catch (e) {
    warn(`#${n} not found (${errMsg(e)})`, `create issue #${n} or drop it from the plan`);
  }
}

console.log(failed ? "\nSome checks failed (see ❌ above)." : "\nAll checks passed.");
process.exit(failed ? 1 : 0);
