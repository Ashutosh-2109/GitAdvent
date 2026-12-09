import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: "GitAdvent",
    description: "Advent of Code for your org's own GitHub issues.",
    permissions: ["identity", "storage", "alarms", "sidePanel", "tabs"],
    host_permissions: ["https://github.com/*", "https://api.github.com/*"],
    action: { default_title: "GitAdvent" },
    // Pin the extension ID so the GitHub OAuth callback URL
    // (https://<id>.chromiumapp.org/) stays stable. Set EXTENSION_KEY in .env
    // — see docs/github-app.md.
    ...(process.env.EXTENSION_KEY ? { key: process.env.EXTENSION_KEY } : {}),
  },
});
