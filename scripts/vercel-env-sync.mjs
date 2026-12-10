#!/usr/bin/env node
/**
 * Sync every variable named in .env.example from the root .env to a Vercel
 * project, for Production and Preview, overwriting existing values (safe to
 * re-run after a key rotation). Values are piped to `vercel env add` on stdin
 * and never printed — only variable NAMES are.
 *
 *   node scripts/vercel-env-sync.mjs [project] [scope]
 *   defaults: gitadvent-api, prayagxplorers-projects
 *   VERCEL_BIN="pnpm dlx vercel@latest" to use a CLI that isn't on PATH.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

const ROOT = resolve(import.meta.dirname, "..");
const project = process.argv[2] ?? "gitadvent-api";
const scope = process.argv[3] ?? "prayagxplorers-projects";
const [bin, ...binArgs] = (process.env.VERCEL_BIN ?? "vercel").split(" ");
const ENVIRONMENTS = ["production", "preview"];

const names = readFileSync(resolve(ROOT, ".env.example"), "utf8")
  .split("\n")
  .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=/)?.[1])
  .filter(Boolean);
const values = parseEnv(readFileSync(resolve(ROOT, ".env"), "utf8"));

const rows = [];
for (const name of names) {
  let value = values[name];
  if (!value) {
    rows.push([name, "missing ❌"]);
    continue;
  }
  // The PEM is stored on one line in .env; Vercel gets the real multi-line key.
  if (name === "GITHUB_APP_PRIVATE_KEY") value = value.replace(/\\n/g, "\n");

  const failedEnvs = ENVIRONMENTS.filter((environment) => {
    const res = spawnSync(
      bin,
      [...binArgs, "env", "add", name, "--environment", environment, "--force", "--yes", "--sensitive", "--project", project, "--scope", scope],
      { input: value, stdio: ["pipe", "ignore", "pipe"], cwd: ROOT },
    );
    if (res.status !== 0) {
      // stderr is the CLI's own message; it never echoes the piped value.
      console.error(`  ${name} (${environment}): ${String(res.stderr).trim().split("\n").pop()}`);
      return true;
    }
    return false;
  });
  rows.push([name, failedEnvs.length ? `failed ❌ (${failedEnvs.join(", ")})` : "set ✅"]);
}

const width = Math.max(...rows.map(([n]) => n.length));
console.log(`\n${project}: Production + Preview`);
for (const [name, status] of rows) console.log(`  ${name.padEnd(width)}  ${status}`);
if (rows.some(([, s]) => s !== "set ✅")) process.exit(1);
