/**
 * GitHub App access.
 * - installationOctokit(id): act as the app in an org (needs only GITHUB_APP_ID + GITHUB_APP_PRIVATE_KEY)
 * - githubApp(): full App with OAuth + webhooks (used by apps/api)
 * - user tokens (posting claim comments as the member) live in github_tokens;
 *   TODO(Dev A): refresh them when expired (8h) using the refresh token.
 */
import { App } from "@octokit/app";
import { env } from "../env";

let fullApp: App | undefined;
let installApp: App | undefined;

export function githubApp(): App {
  fullApp ??= new App({
    appId: env.githubAppId(),
    privateKey: env.githubPrivateKey(),
    oauth: { clientId: env.githubClientId(), clientSecret: env.githubClientSecret() },
    webhooks: { secret: env.githubWebhookSecret() },
  });
  return fullApp;
}

function installationClientApp(): App {
  installApp ??= new App({
    appId: env.githubAppId(),
    privateKey: env.githubPrivateKey(),
  });
  return installApp;
}

export function hasGithubAppConfig(): boolean {
  return Boolean(process.env.GITHUB_APP_ID && process.env.GITHUB_APP_PRIVATE_KEY);
}

export const installationOctokit = (installationId: number) =>
  installationClientApp().getInstallationOctokit(installationId);
