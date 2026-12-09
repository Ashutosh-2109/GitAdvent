/** Server-side config shared by apps/api and apps/mcp. Fails fast on missing vars. */
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name} (see .env.example)`);
  return v;
}

export const env = {
  supabaseUrl: () => required("SUPABASE_URL"),
  supabaseServiceRoleKey: () => required("SUPABASE_SERVICE_ROLE_KEY"),
  githubAppId: () => required("GITHUB_APP_ID"),
  githubPrivateKey: () => required("GITHUB_APP_PRIVATE_KEY").replace(/\\n/g, "\n"),
  githubClientId: () => required("GITHUB_CLIENT_ID"),
  githubClientSecret: () => required("GITHUB_CLIENT_SECRET"),
  githubWebhookSecret: () => required("GITHUB_WEBHOOK_SECRET"),
  sessionJwtSecret: () => required("SESSION_JWT_SECRET"),
  cronSecret: () => required("CRON_SECRET"),
};
