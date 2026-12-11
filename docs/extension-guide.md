# Building the GitAdvent extension: a guide for Dev B

This is your starting point for `apps/extension`. Read [AGENTS.md](../AGENTS.md) first (10 minutes, it has the working rules). Read [architecture.md](architecture.md) when you need to know why something is the way it is.

> **Ownership heads-up.** AGENTS.md and `.github/CODEOWNERS` still list `apps/extension` as Dev A's. Agree on the split with Dev A before you start: who owns the extension now, and who keeps `apps/api`. The extension depends on the API, and every API handler still returns 501. Then update the ownership table in AGENTS.md and CODEOWNERS so AI agents and PR reviews follow the new split.

---

## 1. Where things stand

The extension skeleton is **done and working on mock data**: popup, Pro mode side panel with all six tabs, the claim/renew/release flow, and the content script that highlights issues on github.com with live countdowns. `pnpm typecheck` and `pnpm --filter @gitadvent/extension build` both pass.

What's missing is **real data**: it has never run against the real API, because the API isn't built yet. Your job is to get it demo-ready against the real backend, and to fix whatever breaks on real GitHub pages. See [section 7](#7-your-task-list).

---

## 2. Setup (about 10 minutes)

You need Node 20+, pnpm 11 (`corepack enable` gives you the version pinned in `package.json`), and Chrome.

```bash
pnpm install
```

```bash
cp apps/extension/.env.example apps/extension/.env
```

Keep `VITE_MOCK=1` in `apps/extension/.env` for now. Mock mode needs no API, no Supabase and no GitHub login.

```bash
pnpm dev:ext
```

WXT builds the extension in watch mode and tries to open a Chrome window with it loaded. If it can't find Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick `apps/extension/.output/chrome-mv3-dev`.
3. Pin the 🎄 GitAdvent icon to the toolbar.

**Try it:**

1. Click the icon. You'll see the popup with a yellow **MOCK DATA** strip. Click "Sign in with GitHub" (in mock mode it signs you in instantly).
2. Click **Pro mode ⇥**. The side panel opens and GitHub shrinks to the left.
3. Open any public repo with at least 47 issues, at `https://github.com/<owner>/<repo>/issues`. Mock challenges are mapped onto issues **#41–#47** of whatever repo you're on, so those rows get colored highlights and badges with countdowns.
4. Click a challenge in the side panel. The GitHub tab navigates to that issue, or scrolls to it and pulses it.

To see the UI components on their own, outside the extension:

```bash
pnpm ui
```

---

## 3. Mental model

An MV3 extension is four separate JavaScript contexts. They don't share memory.

```
 popup (compact)        side panel (Pro mode)
 entrypoints/popup      entrypoints/sidepanel
        │  React + hooks + api client  │
        │                              │
        ├──── sendToBackground() ──────┤        chrome.storage
        ▼                              ▼        ┌──────────────────────────┐
     background service worker                  │ local:session  (JWT)     │
     entrypoints/background.ts  ◄──────────────►│ local:selectedOrg        │
     sign-in · 60s poll · tab driving           │ session:dataVersion  ◄───┼── everyone watches this
        │                     ▲                 └──────────────────────────┘
        │ sendToTab()         │ sendToBackground("repo/challenges")
        ▼                     │
     content script on github.com
     entrypoints/github.content.ts
     paints highlights + countdown badges
```

Four ideas carry the whole design:

1. **Popup and side panel call the API directly** through `src/api/client.ts`. The content script **can't**, so it asks the background (`repo/challenges`).
2. **`dataVersion` is the one refresh signal.** Any successful action (`useAction`), sign-in or sign-out, and the background's 60s alarm bump it. Every `useData` hook and the content script refetch when it changes. Don't add point-to-point "refresh" messages; bump the version instead.
3. **Sign-in runs in the background** because the popup closes when the GitHub auth window opens.
4. **Countdowns are computed on the client** from `expiresAt`. Nothing polls for them.

---

## 4. File map

| file | what it does |
|---|---|
| `wxt.config.ts` | manifest: permissions, host permissions, pinned extension `key` |
| `entrypoints/background.ts` | GitHub OAuth (`launchWebAuthFlow` → `api.exchange`), 60s poll alarm, message router, `tab/openIssue` |
| `entrypoints/popup/App.tsx` | compact mode: header with stars and streak, today's 3 challenges, "Pro mode" button |
| `entrypoints/sidepanel/App.tsx` | Pro mode tabs: Today · Season · Calendar · Board · Me · Manage (maintainers only) |
| `entrypoints/github.content.ts` | loads the repo's challenges, repaints on DOM mutations and SPA navigation, ticks countdowns every second |
| `src/api/types.ts` | the `GitAdventApi` interface and `ApiClientError` |
| `src/api/client.ts` | real HTTP client. Every response is parsed with the zod schema from `@gitadvent/shared` |
| `src/api/mock.ts` | the same interface backed by `packages/shared/src/fixtures.ts`, used when `VITE_MOCK=1` |
| `src/session.ts` | `chrome.storage` items: session, selected org, `dataVersion` |
| `src/messaging/protocol.ts` | typed message maps: `BackgroundMessages`, `ContentMessages` |
| `src/hooks/app.tsx` | `AppProvider` / `useApp()`: session, `/me`, selected org, `isMaintainer`, `openIssue()` |
| `src/hooks/data.ts` | `useData()` (fetch and refetch on `dataVersion`), `useAction()` (mutation and bump) |
| `src/views/Shell.tsx` | shared frame: sign-in gate, mock banner |
| `src/views/views.tsx` | container for each tab: fetch with hooks, render `@gitadvent/ui` |
| `src/views/ChallengeList.tsx` | challenge cards plus the claim dialog, renew and release |
| `src/github/selectors.ts` | **every** GitHub DOM selector, plus URL parsing |
| `src/github/annotate.ts` | sets `data-gitadvent-state` attributes and inserts badges (idempotent) |

Outside the extension, you'll import from:

- `@gitadvent/shared`: types, zod schemas (`api.ts`), business rules (`highlightState`, `claimBlockReason`, `isClaimLive`, `formatRemaining`, …), fixtures.
- `@gitadvent/ui`: display components (`ChallengeCard`, `ClaimDialog`, `LeaderboardTable`, `CalendarGrid`, `ScheduleTable`, `Tabs`, `Button`, …), plus `styles.css` and `github-highlights.css`.

---

## 5. Rules that matter most here

The full list is in AGENTS.md. These are the ones you'll hit in the extension:

- **Never re-implement a business rule.** For claim live/expiry, block reasons, highlight state and countdown text, import from `@gitadvent/shared`. If a rule is missing, add it to `packages/shared/src/rules/` with a vitest test. That's a contract change, so tell Dev A.
- **Never hand-write an API type.** Use the schemas and types from `packages/shared/src/api.ts`. If the API needs a new shape, change it there (a contract change again).
- **`packages/ui` only displays.** No fetching, no `chrome.*`, no app state in it. Logic goes in `src/hooks` or `src/views`.
- **No hex colors.** Use the tokens from `packages/ui/src/palette.css` through Tailwind classes (`bg-surface`, `text-fg-muted`, `text-star-easy`, …).
- **GitHub selectors live only in `src/github/selectors.ts`.** Only style our own `data-gitadvent-*` attributes, never GitHub's classes.
- **Never talk to Supabase.** Everything goes through `apps/api`.
- **Never commit `.env` or `*.pem`.**

---

## 6. Recipes

### Add or change a screen

1. If it needs new data, add a method to `GitAdventApi` (`src/api/types.ts`) and implement it in **both** `client.ts` (real, with its zod schema) and `mock.ts` (fixtures).
2. Write a container in `src/views/` that uses `useData(() => api.x(...), [deps], enabled)` for reads and `useAction().run(() => api.y(...))` for writes.
3. Render with `@gitadvent/ui` components. If one doesn't exist, add a display-only component to `packages/ui` with a story, and tell the designers.
4. For a new Pro mode tab, add it to the `tabs` array in `entrypoints/sidepanel/App.tsx`.

### Add a message between contexts

1. Add the entry to `BackgroundMessages` or `ContentMessages` in `src/messaging/protocol.ts`, with `req` and `res` types.
2. Handle it in `onMessages({...})` in `background.ts` or `github.content.ts`.
3. Call it with `sendToBackground("name", data)` or `sendToTab(tabId, "name", data)`. Both are fully typed.

### Highlights broke on GitHub

GitHub changes its markup often. Open the page, inspect the issue title or row, and add a new selector to the **front** of the matching list in `SELECTORS` (`src/github/selectors.ts`). Each list is tried in order. Don't touch `annotate.ts` unless the logic itself is wrong.

### Change how highlights look

Colors are in `packages/ui/src/palette.css` (`--hl-*` tokens). Styles are in `packages/ui/src/github-highlights.css`. Both are designer territory, so coordinate with them.

---

## 7. Your task list

In priority order for the **Fri 11 Dec** demo. The items marked 🔗 depend on the API (`apps/api`), so settle with Dev A who builds which endpoint and when.

### P0: must work for the demo

1. **Real sign-in** 🔗
   - Pin the extension ID: follow "Pinning the extension ID" in [github-app.md](github-app.md) and set `EXTENSION_KEY` in `apps/extension/.env`.
   - Make sure the GitHub App's callback URL is `https://<that-id>.chromiumapp.org/`, and set `VITE_GITHUB_CLIENT_ID`.
   - Needs `POST /auth/github/exchange` in the API.
2. **Switch off mock mode** 🔗
   - Set `VITE_MOCK=0` and `VITE_API_URL=http://localhost:8787`, and run `pnpm dev:api` alongside.
   - The client zod-parses every response, so any mismatch between the API and the contract shows up as a parse error in the console. Fix the API side, not the schema, unless both devs agree.
   - Endpoints in demo order: `/me`, `/orgs/:org/today`, `/repos/:owner/:repo/challenges`, claim, renew, release.
3. **Handle an expired session.** `client.ts` throws `ApiClientError("unauthenticated")` on a 401 but nothing reacts to it. Clear the session with `setSession(null)` so the user sees the sign-in screen again, instead of an error on every tab.
4. **Check highlights on the demo repo.** Test them on the real issue list and issue pages, signed in as two different accounts (claimed by me vs. claimed by someone else). Fix selectors if needed.

### P1: should have

5. **Leaderboard, Calendar and Me** against real data 🔗 (`/seasons/:id/leaderboard`, `/seasons/:id/calendar`).
6. **Manage tab** against real data 🔗: schedule table edits, season creation, MCP key generation. You know the MCP side, so this is the natural link between your two areas.
7. **Side panel only on github.com.** The architecture calls for `chrome.sidePanel.setOptions` per tab, so Pro mode is enabled on github.com tabs only. It isn't done; `background.ts` doesn't call it yet.
8. **Error states.** Show friendly text for `already_claimed`, `claim_limit` and `not_unlocked` (from `ApiClientError.code`) instead of the raw message.

### P2: if there's time

9. An org picker in the popup header, when the member belongs to more than one org.
10. A "copy MCP setup command" button next to the generated key in Manage.

**Cut list if you fall behind** (same as the architecture doc): Calendar view first, then Manage tab editing (keep MCP-only scheduling), then season-claim renewal.

---

## 8. Testing and debugging

**Where the logs are:**

| context | how to open DevTools |
|---|---|
| background | `chrome://extensions` → GitAdvent → "service worker" link |
| popup | right-click the popup → Inspect |
| side panel | right-click inside the panel → Inspect |
| content script | normal DevTools on the github.com tab. Pick the extension's context in the Console dropdown |

- **Storage:** in any extension DevTools, run `await chrome.storage.local.get()` or `await chrome.storage.session.get()`.
- **Reload:** WXT hot-reloads the popup and side panel. Background and content-script changes reload the extension; refresh the GitHub tab after that.
- **Mock gotcha:** mock state is **per context**. A claim made in the popup changes the popup's fake backend, not the background's, so GitHub highlights won't reflect it in mock mode. They will with the real API.

**Manual checklist before a demo run:**

- [ ] Sign in with GitHub → popup shows your avatar, stars and streak.
- [ ] Pro mode opens the side panel and GitHub resizes to the left.
- [ ] Today shows 3 challenges (E/M/H); Backlog and Season issues show up.
- [ ] Today's unclaimed issues are highlighted on the repo's issue list.
- [ ] Claim → the comment appears on the GitHub issue from your account, with the "Claimed via GitAdvent" footer.
- [ ] The highlight changes to "claimed by me" and the countdown ticks.
- [ ] A second account sees "claimed by other" and can't claim it.
- [ ] Release frees the issue, and the comment is edited.
- [ ] A season issue can be renewed.
- [ ] Clicking a challenge in the side panel drives the GitHub tab to it.
- [ ] A maintainer sees the Manage tab; a member doesn't.

---

## 9. Before you open a PR

```bash
pnpm typecheck && pnpm test
```

```bash
pnpm --filter @gitadvent/extension build
```

- If you changed `packages/shared` or `packages/db`, say **"contract change"** in the PR title or description and get Dev A's review.
- Update the "Current status" section in AGENTS.md when a task lands.

### Using an AI agent (Claude Code, Cursor, …)

AGENTS.md is loaded automatically. Point the agent at this file as well, and keep each task small and scoped to `apps/extension`. For example:

> Read docs/extension-guide.md. Do task 3 (handle an expired session) in apps/extension only. Run the checks from section 9.
