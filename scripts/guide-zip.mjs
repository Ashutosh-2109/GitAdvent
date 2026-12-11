#!/usr/bin/env node
/**
 * Build the extension against the live API and put the zip the guide page
 * links to at docs/guide/downloads/gitadvent-extension.zip. The zip holds one
 * folder, gitadvent-extension/, so unzipping gives the folder to pick in
 * chrome://extensions → Load unpacked.
 *
 *   pnpm guide:zip
 *
 * Reads apps/extension/.env (VITE_MOCK must be 0, EXTENSION_KEY must be set so
 * the ID stays ccjlomdhaabkchcnffommkcgkeeklhpj). The bundle only carries
 * public values (API URL, GitHub client ID, app slug, manifest public key).
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseEnv } from "node:util";

const ROOT = resolve(import.meta.dirname, "..");
const EXT = join(ROOT, "apps/extension");
const OUT = join(ROOT, "docs/guide/downloads/gitadvent-extension.zip");

const envFile = join(EXT, ".env");
if (!existsSync(envFile)) throw new Error("apps/extension/.env is missing (copy .env.example)");
const env = parseEnv(readFileSync(envFile, "utf8"));
if (env.VITE_MOCK === "1") throw new Error("VITE_MOCK=1: refusing to publish a mock build");
if (!env.EXTENSION_KEY) throw new Error("EXTENSION_KEY is empty: the extension ID would not be pinned");

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

run("pnpm", ["--filter", "@gitadvent/extension", "build"], { cwd: ROOT });

const staging = mkdtempSync(join(tmpdir(), "gitadvent-zip-"));
cpSync(join(EXT, ".output/chrome-mv3"), join(staging, "gitadvent-extension"), { recursive: true });
mkdirSync(join(ROOT, "docs/guide/downloads"), { recursive: true });
rmSync(OUT, { force: true });
run("zip", ["-qr", "-X", OUT, "gitadvent-extension"], { cwd: staging });
rmSync(staging, { recursive: true, force: true });

console.log(`wrote ${OUT.slice(ROOT.length + 1)}`);
