/**
 * Point the GitHub App's webhook at a deployed API, then prove it works by
 * redelivering the latest delivery and waiting for its status code.
 * Leaves the webhook secret untouched. Prints URLs and status codes only.
 *
 *   pnpm --filter @gitadvent/core set:webhook https://<api>.vercel.app
 */
import { githubApp } from "../src/github/app";

const apiUrl = process.argv[2]?.replace(/\/+$/, "");
if (!apiUrl?.startsWith("https://")) {
  console.error("Usage: set-webhook-url.ts https://<api host>");
  process.exit(1);
}
const hookUrl = `${apiUrl}/webhooks/github`;
const { octokit } = githubApp();

// 1. Update the URL only (omitting `secret` keeps the current one). The body goes
// in `data` because `url` is octokit's own option for the endpoint URL.
const { data: config } = await octokit.request("PATCH /app/hook/config", {
  data: { url: hookUrl, content_type: "json" },
} as never);
console.log(`✅ Webhook config: url=${config.url} content_type=${config.content_type}`);

// 2. Redeliver the latest delivery so the new URL gets a real, signed request.
const { data: deliveries } = await octokit.request("GET /app/hook/deliveries", { per_page: 1 });
const latest = deliveries[0];
if (!latest) {
  console.log("⚠️  No deliveries yet, nothing to redeliver. Trigger any event (e.g. edit an issue) and re-run.");
  process.exit(0);
}
console.log(`↻ Redelivering ${latest.event}.${latest.action ?? ""} (delivery ${latest.id}, guid ${latest.guid})`);
const sentAt = Date.now();
await octokit.request("POST /app/hook/deliveries/{delivery_id}/attempts", {
  // Delivery ids exceed 2^53 (octokit returns a bigint), so keep every digit.
  delivery_id: String(latest.id) as never,
});

// 3. Poll for the new attempt (same guid, redelivery, newer than our request).
let statusCode: number | undefined;
for (let i = 0; i < 20 && statusCode === undefined; i++) {
  await new Promise((r) => setTimeout(r, 3000));
  const { data } = await octokit.request("GET /app/hook/deliveries", { per_page: 30 });
  const attempt = data.find(
    (d) => d.guid === latest.guid && d.redelivery && d.id !== latest.id && Date.parse(d.delivered_at) >= sentAt - 5000,
  );
  statusCode = attempt?.status_code;
}

// 2xx: 200 once handled (a redelivery is usually a duplicate, which also answers 200).
if (statusCode !== undefined && statusCode >= 200 && statusCode < 300) {
  console.log(`✅ Redelivery answered ${statusCode}: URL and webhook secret match.`);
} else if (statusCode === 401) {
  console.log("❌ Redelivery answered 401: GITHUB_WEBHOOK_SECRET on Vercel doesn't match the App's webhook secret.");
  process.exit(1);
} else {
  console.log(`❌ Redelivery status: ${statusCode ?? "no attempt seen within 60s"}`);
  process.exit(1);
}
