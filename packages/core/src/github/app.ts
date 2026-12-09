/**
 * GitHub App access.
 * - installationOctokit(id): act as the app in an org (read issues, list repos)
 * - user tokens (posting claim comments as the member) live in github_tokens;
 *   TODO(Dev A): refresh them when expired (8h) using the refresh token.
 */
import { App } from "@octokit/app";
import { env } from "../env";

let app: App | undefined;

export function githubApp(): App {
  app ??= new App({
    appId: env.githubAppId(),
    privateKey: env.githubPrivateKey(),
    oauth: { clientId: env.githubClientId(), clientSecret: env.githubClientSecret() },
    webhooks: { secret: env.githubWebhookSecret() },
  });
  return app;
}

export const installationOctokit = (installationId: number) => githubApp().getInstallationOctokit(installationId);
