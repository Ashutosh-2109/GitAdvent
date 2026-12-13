/**
 * Dev CLI: `pnpm --filter @gitadvent/mcp create-key <org-login> [--member <github-login>]`
 * Generates a new Bearer API key, stores only its SHA-256 hash in `api_keys`,
 * and prints the plaintext key once.
 */
import { createOrgApiKey } from "@gitadvent/core";

/** Parses `<org-login>` and optional `--member` / `-m` flag from CLI arguments. */
function parseArgs(argv: string[]): { orgLogin?: string; memberLogin?: string } {
  let orgLogin: string | undefined;
  let memberLogin: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--member" || arg === "-m") {
      memberLogin = argv[++i];
    } else if (!arg.startsWith("-") && !orgLogin) {
      orgLogin = arg;
    }
  }
  return { orgLogin, memberLogin };
}

/** Provisions one org API key via `@gitadvent/core` and prints `claude mcp add` commands. */
async function main() {
  const { orgLogin, memberLogin } = parseArgs(process.argv.slice(2));
  if (!orgLogin) {
    console.error("Usage: pnpm --filter @gitadvent/mcp create-key <org-login> [--member <github-login>]");
    process.exit(1);
  }

  const created = await createOrgApiKey({ orgLogin, createdByLogin: memberLogin });

  console.log(`Created API key for ${created.orgLogin} (id: ${created.id}, prefix: ${created.prefix})`);
  console.log("Save this key now — it will not be shown again:\n");
  console.log(`  ${created.key}\n`);
  console.log("Connect with Claude Code:");
  console.log(`  claude mcp add --transport http gitadvent http://localhost:8788/mcp --header "Authorization: Bearer ${created.key}"`);
  console.log(`  claude mcp add --transport http gitadvent-pr http://localhost:8788/mcp/pr-review --header "Authorization: Bearer ${created.key}"`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
