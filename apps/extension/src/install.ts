/**
 * GitHub App install page. Installing it on an account or org (and picking
 * repos) is how a project joins GitAdvent: the installation webhook adds the
 * org, and its owner / org admins become maintainers (apps/api/src/roles.ts).
 * On an existing install the same page lets you change which repos are in.
 */
const APP_SLUG = import.meta.env.VITE_GITHUB_APP_SLUG || "gitadvent-prayag-01";

export const INSTALL_URL = `https://github.com/apps/${APP_SLUG}/installations/new`;

export function openInstallPage() {
  window.open(INSTALL_URL, "_blank", "noopener");
}
