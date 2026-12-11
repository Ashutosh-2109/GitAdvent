# Manual tests before the demo: Fri 11 Dec 2026

A checklist of hands-on tests to run today, before the review and the live demo. Every test is based on what the code does now (checked against `apps/api`, `apps/extension`, `apps/mcp` and `packages/core` on 11 Dec), not on the original plan. The demo script itself is in [demo.md](demo.md).

## How to use this file

1. Do the **Prerequisites** and **Prep** below first.
2. Follow the **Suggested run order** at the end. It does all P0 tests first and groups the tests that need both accounts so you only have to sit together once or twice.
3. Tick the checkbox when a test is done and fill in its **Result** line. Copy pass/fail into the **Results summary** table at the bottom.
4. A test marked ⚠️ changes live demo data. Do what its **Afterwards** line says, and always do **Reset before the demo** at the end.
5. If something fails, write down what you saw (screenshot, error text, time in IST) and check the place listed under **If it fails** before asking for help.

Avoid testing between **17:50 and 18:10 IST**. At 18:00 the season moves to the next day, and issues jump from *Today* to *Backlog*, which makes results confusing.

### Accounts

| account | role | who usually uses it |
|---|---|---|
| **prayagxplorer** | Maintainer. Owns the demo repo, the GitHub App and the Vercel and Supabase projects. Runs Claude Code with the MCP server. Sees the **Manage** tab. | Prayag |
| **Ashutosh-2109** | Claimer, a normal member. Opens PRs from a fork. | Ashutosh |

### Setup facts

| | |
|---|---|
| Demo repo | https://github.com/prayagxplorer/VIT.alumni |
| Season | "Winter Season 2026": 10 days, unlocks 18:00 IST, status `active`. Seeded issues #1–#12 (season issues: #11, #12). |
| Stage issue | **#13**: don't use it for any test (see [demo.md](demo.md)) |
| API | https://gitadvent-api.vercel.app |
| MCP | https://gitadvent-api.vercel.app/mcp (and `/mcp/pr-review`) |
| UI gallery (Ladle) | https://gitadvent-ui.vercel.app |
| GitHub App deliveries | https://github.com/settings/apps/gitadvent-prayag-01/advanced → **Recent Deliveries** (only prayagxplorer can open it) |

### Prerequisites

- [ ] The extension is installed and signed in, in **one Chrome profile per account**, following [testing-live.md](testing-live.md). The ID on `chrome://extensions` must be `ccjlomdhaabkchcnffommkcgkeeklhpj`. (Test S-P0-2 checks this.)
- [ ] Claude Code on the maintainer's laptop has the `gitadvent` MCP server connected, following [mcp-setup.md](mcp-setup.md) §1–2. `claude mcp list` shows `gitadvent` as connected.
- [ ] Ashutosh-2109 has a fork of VIT.alumni with a branch **`fix-readme-typos`** (a real one-line README fix) for the stage. **Never open a PR from it and never merge it before the demo.**
- [ ] Prayag has the repo checked out with a filled-in root `.env`, which is needed for `pnpm seed:demo`.

### Prep: rehearsal issues and branches (~10 min, prayagxplorer + Ashutosh-2109)

Tests that claim, open PRs or merge **must not use #13**. Merging closes an issue, and a closed issue can't be scheduled again. They also shouldn't use #1–#12: the seed skips a seeded issue that's closed on GitHub, and test comments left on those issues show up in the demo. Use throwaway issues instead.

1. As **prayagxplorer**, open four issues on VIT.alumni and write their numbers here:

   | name | title to use | used by | number |
   |---|---|---|---|
   | Rehearsal **A** | `Rehearsal A: solo webhook test` | S-P0-7, S-P0-8, S-P0-9 | #___ |
   | Rehearsal **B** | `Rehearsal B: PR edge cases` | D-H-1 to D-H-4, D-M-1, D-L-1, D-L-2, S-L-2 | #___ |
   | Rehearsal **C** | `Rehearsal C: demo dry run` | D-P0-2 | #___ |
   | Rehearsal **D** | `Rehearsal D: manage and sweep` | S-M-1, S-M-2, S-L-1 | #___ |

2. As **Ashutosh-2109**, create these branches in the fork, each with one tiny commit to a **new file** (on GitHub: **Add file → Create new file**, e.g. `rehearsal/b1.md`, then **Commit changes → Create a new branch**). Don't open any PR yet. Don't touch `README.md`, so nothing conflicts with `fix-readme-typos` later.
   - `rehearsal-b-1` and `rehearsal-b-2` (for Rehearsal B)
   - `rehearsal-c` (for the dry run)

### Priority legend

| priority | meaning |
|---|---|
| **P0 Must** | On the demo path. If it fails, the demo breaks. Fix it before anything else. |
| **High** | Visible in the demo, but there's a fallback. |
| **Medium** | Features we may show if there's time. |
| **Low** | Edge cases, not shown in the demo. |

### Where to look when something fails

| place | how to open it | what it tells you |
|---|---|---|
| **Vercel runtime logs** | vercel.com → project **gitadvent-api** → **Logs**. Filter by path (e.g. `/challenges`) or by text such as `[webhook]`, `[github]`, `[cron]`. | API errors (500s), GitHub refusals, the result of each webhook, sweep runs |
| **GitHub App Recent Deliveries** | the link in Setup facts → **Recent Deliveries** → click a delivery → **Response** tab | Whether GitHub reached the API, the status code, and the `result` text that says why a star was or wasn't given. **Redeliver** button. |
| **Popup console** | right-click inside the open popup → **Inspect** → Console | API client errors in the popup |
| **Side panel console** | right-click inside the side panel → **Inspect** → Console | API client errors in Pro mode |
| **Service worker console** | `chrome://extensions` → GitAdvent card → the **service worker** link → Console | sign-in errors, `[gitadvent] … failed` messages, the 60 s poll |
| **GitHub tab console** | F12 on the github.com tab → Console | content script (highlights, badges) errors |

---

## Part 1: Solo tests (one person, one GitHub account)

### Solo · P0 Must

- [ ] **S-P0-1 · API health and auth gates**
  - **Account:** none, any terminal · **Time:** ~3 min
  - **Steps:**
    1. `curl -s https://gitadvent-api.vercel.app/health`
    2. `curl -s -X POST https://gitadvent-api.vercel.app/mcp -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`
    3. The same command with `-H "Authorization: Bearer wrong-key"` added.
    4. Repeat step 2 against `https://gitadvent-api.vercel.app/mcp/pr-review`.
    5. `curl -s https://gitadvent-api.vercel.app/me`
    6. `curl -s -X POST https://gitadvent-api.vercel.app/webhooks/github -d '{}'`
    7. `curl -s -o /dev/null -w "%{http_code}\n" https://gitadvent-ui.vercel.app`
  - **Expected:**
    1. `{"ok":true}`
    2. HTTP 401: `{"error":"unauthorized","message":"Missing Authorization: Bearer <api-key> header"}`
    3. HTTP 401: `{"error":"unauthorized","message":"Invalid or revoked API key"}`
    4. The same 401 as step 2.
    5. `{"code":"unauthenticated","message":"Sign in with GitHub first"}`
    6. `{"code":"forbidden","message":"Bad signature"}`
    7. `200`
  - **If it fails:** a timeout or a Vercel error page means the deployment is down. Check Vercel → gitadvent-api → **Deployments** (latest one ready?) and **Logs**. Remember Vercel deploys from the fork mirror, which syncs from `main` about every 10 min.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-P0-2 · Install the extension and sign in with GitHub (once per account)**
  - **Account:** each account in its own Chrome profile · **Time:** ~5 min per account
  - **Steps:**
    1. Follow [testing-live.md](testing-live.md) → *Install*: load the unzipped build with **Load unpacked**.
    2. On `chrome://extensions`, check the ID on the GitAdvent card. Pin the extension to the toolbar.
    3. Click the GitAdvent icon → **Sign in with GitHub** → approve on GitHub's screen.
  - **Expected:** the ID is `ccjlomdhaabkchcnffommkcgkeeklhpj`. After approving, the popup shows the header **🎄 GitAdvent** with your avatar and star count, a **Pro mode ⇥** button, and a **Day N of 10** list. There's no "MOCK DATA" strip.
  - **If it fails:**
    - "The redirect_uri is not associated with this application": wrong ID. See testing-live.md → Troubleshooting.
    - An error under the sign-in button: service worker console, and Vercel logs for `/auth/github/exchange`.
  - **Result:** prayagxplorer ☐ Pass ☐ Fail · Ashutosh-2109 ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-P0-3 · Popup and Pro mode side panel, every tab**
  - **Account:** any (prayagxplorer also checks the Manage tab appears) · **Time:** ~5 min
  - **Steps:**
    1. Open https://github.com/prayagxplorer/VIT.alumni/issues. Click the GitAdvent icon.
    2. Look at the popup, then click **Pro mode ⇥**.
    3. In the side panel, click every tab in turn: **Today**, **Season**, **Calendar**, **Board** and **Manage** (maintainer only), then click your avatar (top right) for the profile.
  - **Expected:**
    - **Popup:** header with your avatar, star count, a 🔥 number only if you have a streak, and **Pro mode ⇥**. Below it, **Day N of 10** with today's challenge cards (compact; no backlog in the popup). After a fresh seed that's three cards: easy, medium and hard (#1, #5, #9).
    - **Pro mode ⇥:** the popup closes, the side panel opens on the right, and the GitHub page shrinks to the left. The panel header shows **🎄 GitAdvent** and the org `prayagxplorer`.
    - **Today:** "Day N of 10" with today's cards, then **Backlog — still earns stars**. Ghost-owned backlog cards say **Merged** or **PR open**.
    - **Season:** "Season issues · renew your claim daily" with #11 and #12.
    - **Calendar:** 10 day cards. Future days are greyed out, today has a colored border, and each unlocked day shows one star pair per daily challenge.
    - **Board:** track tabs Overall / Easy / Medium / Hard / Season. Overall lists ghost-aurora, ghost-nimbus and ghost-quasar.
    - **Profile** (click your avatar, top right): (total stars, "🔥 N day streak"), "Your active claims", and **Sign out**.
    - **Manage:** visible **only** for prayagxplorer.
  - **If it fails:** a red notice or a stuck "Loading…" → side panel console, then Vercel logs for `/orgs/prayagxplorer/today`, `/me`, `/seasons/…`. "No active season for prayagxplorer yet" → the season isn't `active` (re-run `pnpm seed:demo`).
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-P0-4 · Content script highlights on GitHub, and in-page navigation**
  - **Account:** any, signed in · **Time:** ~6 min
  - **Steps:**
    1. Open https://github.com/prayagxplorer/VIT.alumni/issues and wait 2 seconds.
    2. Click the title of a highlighted issue (GitHub navigates without a full page load).
    3. Press the browser's **Back** button.
    4. Click the repo's **Pull requests** tab, then the **Issues** tab again.
    5. Open an issue that isn't a challenge, then reload a challenge issue page directly (F5).
  - **Expected:**
    1. Challenge rows get a colored highlight and a badge next to the title: **🎄 Today** (today's three), **🎄 Backlog**, **🎄 Season** (#11, #12), **🎄 Merged** or **🎄 PR open** (ghost-owned backlog). Non-challenge issues have nothing.
    2. On the issue page, the header is highlighted and the badge sits next to the title, with no reload needed.
    3. and 4. The badges come back on the list each time, with no reload.
    5. A non-challenge issue has no badge. After F5, the badge is back.
    - The live ⏳ countdown only shows on claimed issues. It's checked in S-P0-8.
  - **If it fails:** GitHub tab console. Check that you're signed in (signed-out users get no highlights). If badges are missing on only one kind of page, GitHub changed its markup: the fix goes in `apps/extension/src/github/selectors.ts`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-P0-5 · Clicking in the side panel drives the GitHub tab**
  - **Account:** any · **Time:** ~3 min
  - **Steps:**
    1. GitHub tab on the VIT.alumni issues list, Pro mode open on **Today**.
    2. Click the **title** of a card (e.g. #9).
    3. Navigate the GitHub tab somewhere else (e.g. the repo's Code tab), then click a card title again.
  - **Expected:**
    2. The GitHub tab scrolls to that row and its highlight pulses for about 2–3 seconds.
    3. The GitHub tab navigates to that issue's page, and the badge appears there.
  - **If it fails:** service worker console (`tab/openIssue`). The GitHub tab must be the active tab in the same window as the panel.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-P0-6 · MCP from Claude Code: connected, and the read-only tools work**
  - **Account:** prayagxplorer (Claude Code with the `gitadvent` server) · **Time:** ~5 min
  - **Steps:**
    1. In a terminal: `claude mcp list`
    2. Start `claude` and ask: *"Use the gitadvent MCP tools: get_seasons, then get_season_status for Winter Season 2026, then get_scheduled_issues for it. Show me a short summary."*
  - **Expected:**
    1. `gitadvent` is listed as connected.
    2. `get_seasons` returns **Winter Season 2026**: active, 10 days, unlock 18:00, Asia/Kolkata. `get_season_status` gives a `current_day`. `get_scheduled_issues` lists #1–#12, each with a day, a difficulty and `published` true or false. After a fresh seed, **#13 isn't listed**.
  - **If it fails:** run `/mcp` inside Claude Code and reconnect. A 401 means the key is wrong or revoked (mcp-setup.md §1). Otherwise check the Vercel logs for `/mcp`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-P0-7 · Schedule a hidden challenge over MCP, then unlock it 2 minutes ahead: it appears on its own**
  - **Account:** prayagxplorer (Claude Code + extension) · **Time:** ~10 min
  - ⚠️ **Changes live data:** adds Rehearsal A to Winter Season 2026. **Afterwards:** nothing now. S-P0-8 and S-P0-9 use it, and the reset removes it.
  - **Steps:**
    1. In Claude Code, paste (replace `<A>`):
       ```text
       Use the gitadvent MCP tools. Get the active season with get_seasons and its current_day with get_season_status. Run: date -u +%Y-%m-%dT%H:%M:%SZ
       Then call schedule_issue for prayagxplorer/VIT.alumni issue #<A>: type daily, difficulty easy, day_number = current_day, unlock_at = now + 60 minutes (UTC, ending in Z). Then show me that challenge from get_scheduled_issues and tell me its schedule_id.
       ```
    2. Look at the extension: Pro mode **Today**, the **Manage** tab, and the GitHub issues list.
    3. In Claude Code:
       ```text
       Run date -u +%Y-%m-%dT%H:%M:%SZ again and call update_schedule on that schedule_id with unlock_at = now + 2 minutes (UTC). Tell me the new unlock_at in IST.
       ```
    4. Don't touch the extension. Keep the side panel open on **Today** and watch it, and the GitHub issues list, until about 1 minute after the reported unlock time.
  - **Expected:**
    1. The tool returns a `schedule_id`. The challenge shows `published: false`. A warning that today's easy slot is already taken is normal.
    2. Rehearsal A is **not** in Today and has **no badge** on GitHub. In **Manage** it's listed with **🔒 hidden** and dimmed.
    3. The tool confirms the new `unlock_at`.
    4. Within about 60 s of the unlock time, Rehearsal A appears in **Today** (easy, with a **Claim** button), and the GitHub list shows **🎄 Today** next to it. No reload or reopen is needed. (The background bumps a refresh signal every 60 s.)
  - **If it fails:** check `get_scheduled_issues` shows `published: true` after the unlock time. If it does but nothing appears, wait one more minute, then reopen the popup. Look at the side panel console and the Vercel logs for `/orgs/prayagxplorer/today`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-P0-8 · Claim with the default comment, live countdown, then release**
  - **Account:** any (prayagxplorer or Ashutosh-2109) · **Time:** ~5 min
  - ⚠️ **Changes live data:** posts and edits a real comment on Rehearsal A. **Afterwards:** nothing (it's a throwaway issue).
  - **Steps:**
    1. Pro mode → **Today** → **Claim** on Rehearsal A.
    2. In the dialog, keep **Default comment**, read the preview, click **Claim issue**.
    3. Look at the GitHub tab (it opens the issue by itself), the card, and **Profile**.
    4. Watch the countdown for a minute.
    5. Click **Release** on the card.
  - **Expected:**
    2. The preview shows the comment text plus the footer "🎄 Claimed via GitAdvent · locked until …".
    3. A new comment on Rehearsal A **from your own GitHub account** says:
       > I'm picking this up as today's GitAdvent challenge 🌟
       > ———
       > 🎄 Claimed via GitAdvent · locked until **11 Dec, h:mm pm IST**

       The time is 3 hours from now (easy). The badge on the issue is **🎄 Your claim ⏳ 2h 59m**. The card says **Your claim · you · ⏳ …** with a **Release** button. **Profile → Your active claims** lists Rehearsal A.
    4. The countdown goes down (minutes when over 1 h; `m:ss` ticking every second under 1 h).
    5. The same comment is **edited** (not a new comment) to "🔓 I've released this issue — it's open for anyone again." with the footer "🎄 Released via GitAdvent". The badge goes back to **🎄 Today**, the card shows **Claim** again, and Profile shows "No active claims".
  - **If it fails:**
    - "Your GitHub sign-in expired, sign in again": Profile (avatar) → Sign out → sign in.
    - "GitHub didn't accept the claim comment, so the claim was undone": nothing was claimed. Check the Vercel logs for `[github] claim comment … failed`.
    - "You already hold a live claim of this type": release your other daily claim first (Profile, click your avatar).
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-P0-9 · First live webhook: PR star and merge star (one account)**
  - **Account:** prayagxplorer (claims, opens the PR and merges it himself) · **Time:** ~12 min
  - Why P0: **no real `pull_request` webhook has reached the API yet.** This proves the GitHub → API → star path with one person, before the two-person dry run.
  - ⚠️ **Changes live data:** prayagxplorer earns 2 stars on the live leaderboard; Rehearsal A gets closed by the merge; a test file lands on `main`. **Afterwards:** `pnpm seed:demo --reset` before the demo (see Reset).
  - **Steps:**
    1. Pro mode → **Today** → **Claim** Rehearsal A (default comment).
    2. On GitHub in VIT.alumni: **Add file → Create new file** → `rehearsal/a.md` with one line → **Commit changes… → Create a new branch** `rehearsal-a` → **Propose changes**.
    3. Make the PR description exactly `Closes #<A>` → **Create pull request**.
    4. Wait about 10 s. Open Recent Deliveries and click the newest `pull_request.opened` → **Response**.
    5. Look at the claim comment on Rehearsal A, then the extension (reopen the popup to skip the 60 s wait): the badge, the popup header, **Profile**, **Calendar**.
    6. **Only once the green star shows**, merge the PR: **Merge pull request → Confirm merge**.
    7. Recent Deliveries: the newest `pull_request.closed`, and `issues.closed`. Then the extension again, and **Board**.
  - **Expected:**
    4. Status 200, body `{"ok":true,"result":"#<A> pr star"}`.
    5. The claim comment is **edited** to "… 🎄 Claimed via GitAdvent · PR #N opened — locked until it's merged or closed". The badge says **🎄 PR open**. The popup header shows 1 star and 🔥1. **Profile** shows one **green** (easy) PR star and "🔥 1 day streak". **Calendar**: today's slot for Rehearsal A has its first star filled green.
    7. `pull_request.closed` → `{"ok":true,"result":"#<A> merge star"}`. `issues.closed` → `"0 challenge(s) closed"` (merged stays merged). If GitHub delivered `issues.closed` *before* the merge event it says `"1 challenge(s) closed"`, which is also fine: the merge event then sets the challenge to merged. The badge says **🎄 Merged**. **Profile** now has a **purple** merge star next to the green one (2 stars). Calendar shows both stars. **Board → Overall** lists prayagxplorer with 2 stars. The claim comment isn't edited again on merge.
  - **If it fails:**
    - No delivery, or a non-2xx: click **Redeliver**. Check the webhook URL in the App settings, and the Vercel logs (`[webhook]`).
    - 200 with another `result`: `#<A> unclaimed` / `claim_not_live` → claim first, then **edit the PR description** (any change) to send `pull_request.edited`. `author isn't a GitAdvent member` → that account isn't signed in to the extension. `no linked challenges` → the body lacks `Closes #<A>`. `repo not tracked` → the App isn't installed on the repo.
    - Never redeliver a delivery that already returned 200 to "retry": it's deduped and does nothing.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

### Solo · High

> S-H-1 → S-H-2 → S-H-3 are one chain: run them back to back with the same account. Ashutosh-2109 is a good choice. They use **#2** (an unclaimed backlog issue) and season issue **#11**, so delete the test comments afterwards.

- [ ] **S-H-1 · Claim with custom comment text: the footer still appears**
  - **Account:** any (same as S-H-2/3) · **Time:** ~4 min
  - ⚠️ **Changes live data:** a real comment on #2, and a live claim kept for S-H-2. **Afterwards:** released in S-H-3; then delete the comment on GitHub (comment **⋯ → Delete**).
  - **Steps:**
    1. Pro mode → **Today** → **Backlog** → **Claim** on #2.
    2. Choose **Write my own** and type `Testing GitAdvent custom text, please ignore`. Check the preview. Click **Claim issue**.
  - **Expected:** the preview and the posted comment both show your text **instead of** the default first line, and **still** end with "🎄 Claimed via GitAdvent · locked until **… IST**" (3 h for easy, 6 h for medium). The comment is from your account, and the badge says **🎄 Your claim** with a countdown.
  - **If it fails:** as in S-P0-8.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-H-2 · Claim limit: 1 live daily + 1 live season claim per member**
  - **Account:** same as S-H-1, still holding #2 · **Time:** ~4 min
  - ⚠️ **Changes live data:** a claim comment on #11. **Afterwards:** released in S-H-3; delete the comment.
  - **Steps:**
    1. **Today** tab: look at the **Claim** button of another unclaimed daily issue (e.g. #1 or #9). Hover over it.
    2. **Season** tab → **Claim** #11 → default comment → **Claim issue**.
    3. **Season** tab: look at #12's **Claim** button.
  - **Expected:**
    1. **Claim** is disabled. The tooltip and the small text under the card say "You already hold a claim of this type".
    2. The season claim **works** (a different type). The comment reads "I'm working on this as a GitAdvent season issue and will renew my claim daily while I'm on it." with the footer "… locked until **…** (renewed daily)", about 24 h ahead.
    3. #12's **Claim** is disabled with the same text.
  - **If it fails:** the side panel console. If a second daily claim goes through, report it as a bug (the limit lives in `packages/shared/src/rules/claims.ts`).
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-H-3 · Renew a season claim, then release both claims**
  - **Account:** same as S-H-2 · **Time:** ~6 min
  - ⚠️ **Changes live data:** edits the comments on #11 and #2. **Afterwards:** delete both comments on GitHub so the demo issues look clean.
  - **Steps:**
    1. Write down the "locked until" time in the #11 comment. Wait at least **2 minutes** after the claim.
    2. **Season** tab → **Renew** on #11. Reload the #11 issue page.
    3. **Release** #11 (Season tab), then **Release** #2 (Today → Backlog).
  - **Expected:**
    2. The **same** comment now says "locked until" a later time (about 24 h from the moment of renewal, so later than before by the minutes you waited). The countdown restarts near `23h 59m`. The **Renew** button only exists on your own live season claim.
    3. Both comments are edited to the "🔓 I've released this issue" text. Both cards show **Claim** again, and Profile shows "No active claims".
  - **If it fails:** "Only a live season-issue claim can be renewed" means the claim was no longer `active`. Look at the Vercel logs for `/claims/…/renew`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-H-4 · Manage tab: the schedule table shows hidden challenges (read only)**
  - **Account:** prayagxplorer · **Time:** ~3 min
  - **Steps:**
    1. Pro mode → **Manage**.
    2. Compare the table with `get_scheduled_issues` from S-P0-6.
    - **Don't change any dropdown or checkbox and don't click ✕ here.** Each change saves straight away, and ✕ has no confirmation.
  - **Expected:** the section title is "Winter Season 2026 · 10 days · unlocks 18:00". The table has the columns Issue / Day / Level / Lock / ⚡ / ✕. Rows that haven't unlocked yet are dimmed and marked **🔒 hidden** (after a fresh seed: tomorrow's issue and the later spare). Season issues show a **Season** tag instead of a day. The number of rows matches `get_scheduled_issues`. Below it, the **Agent access (MCP)** section has a **Generate MCP key** button.
  - **If it fails:** a 403 notice means `org_roles` doesn't see prayagxplorer as maintainer: Vercel logs for `/seasons/…/schedule`. If the create-season form shows instead of the table, the season isn't `active`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-H-5 · Sign out and sign back in**
  - **Account:** any · **Time:** ~3 min
  - **Steps:**
    1. Keep the VIT.alumni issues list open. Pro mode → **Profile** → **Sign out**.
    2. Look at the side panel, the popup and the GitHub tab.
    3. Sign in again from the popup.
  - **Expected:**
    2. The panel and popup show "Sign in with GitHub". The GitHub badges and highlights **disappear without a reload**.
    3. After approving, everything comes back, including the badges, without a reload.
  - **If it fails:** the service worker console. This is the demo's fix for "sign-in expired", so it must work.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-H-6 · Fallback: the Ladle gallery**
  - **Account:** none · **Time:** ~3 min
  - **Steps:**
    1. Open https://gitadvent-ui.vercel.app.
    2. Open each story under **Components**: All States, Compact, Claim Limit Reached, Claim Flow, Profile, Leaderboard, Calendar, Schedule, Primitives.
  - **Expected:** every story renders with fixture data and no error overlay. Claim Flow shows the dialog with the comment preview and footer. Profile shows colored stars.
  - **If it fails:** Vercel → the Ladle project → Deployments. Locally, `pnpm ui` serves the same gallery.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-H-7 · Fallback: the extension in mock mode**
  - **Account:** none (a **third** Chrome profile, so the mock build doesn't replace the live one) · **Time:** ~10 min
  - **Steps:**
    1. In `apps/extension/.env` set `VITE_MOCK=1`, then run `pnpm --filter @gitadvent/extension build`.
    2. Copy `apps/extension/.output/chrome-mv3` to a separate folder (e.g. `~/gitadvent-mock`). **Then set `VITE_MOCK=0` again and rebuild**, in case any live profile loads `.output` directly.
    3. In the third profile: `chrome://extensions` → **Load unpacked** → `~/gitadvent-mock`.
    4. Click the icon → **Sign in with GitHub**.
    5. Open an issue page numbered 41–47 of any public repo, e.g. https://github.com/facebook/react/issues/41, then #42 to #47.
  - **Expected:**
    4. Sign-in is instant (no GitHub screen). A yellow **MOCK DATA** strip shows under the header, and every tab shows fixture data.
    5. Those issues get GitAdvent badges and highlights.
    - Known mock quirk: a claim made in the popup doesn't change the GitHub badges, because mock state is per extension context.
  - **If it fails:** the build output in the terminal; the service worker console of the third profile.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

### Solo · Medium

> S-M-1 → S-M-2 use Rehearsal D. S-L-1 reuses it afterwards.

- [ ] **S-M-1 · Manage tab: edit day and difficulty**
  - **Account:** prayagxplorer · **Time:** ~6 min
  - ⚠️ **Changes live data:** schedules and edits Rehearsal D. **Afterwards:** S-M-2 removes it.
  - **Steps:**
    1. In Claude Code: *"Use get_season_status for the current_day, then schedule_issue prayagxplorer/VIT.alumni #<D> as daily, medium, day_number = current_day + 3. Don't set unlock_at."*
    2. Pro mode → **Manage**. Find Rehearsal D (🔒 hidden).
    3. Change its **Day** dropdown to a **later** day (current_day + 4, at most 10). **Never pick today or an earlier day**: the challenge would unlock for everyone at once.
    4. Change its **Level** dropdown to **Hard**.
    5. In Claude Code: *"Show me #<D> from get_scheduled_issues."*
  - **Expected:** each change saves straight away with no error notice, and the row stays **🔒 hidden**. `get_scheduled_issues` shows the new `day_number`, `difficulty: hard`, and an `unlock_at` of **18:00 IST on that day** (changing the day recalculates the unlock time).
  - **If it fails:** the red notice text in the Manage tab; Vercel logs for `PATCH /challenges/…`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-M-2 · Manage tab: remove a challenge, and the refusal when it has stars**
  - **Account:** prayagxplorer · **Time:** ~4 min
  - ⚠️ **Changes live data:** deletes Rehearsal D's challenge. If the refusal check fails, it would close a seeded backlog challenge. **Afterwards:** if a seeded challenge vanished from Today/Backlog, run `pnpm seed:demo` (no reset needed; it re-opens #1–#12).
  - **Steps:**
    1. **Manage** → click **✕** on Rehearsal D (hidden).
    2. Ask Claude Code for `get_scheduled_issues` again.
    3. Click **✕** on a backlog row that a ghost **merged** (a Merged badge in Today → Backlog).
  - **Expected:**
    1. The row disappears. A hidden challenge is deleted for good.
    2. Rehearsal D isn't listed any more.
    3. A red notice: `Schedule "…" already has awarded stars and cannot be removed`. The row stays. (A challenge with a live claim is refused the same way. An unlocked challenge without stars is *closed*, not deleted, and its row stays.)
  - **If it fails:** Vercel logs for `DELETE /challenges/…`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-M-3 · Manage tab: Generate MCP key**
  - **Account:** prayagxplorer · **Time:** ~5 min
  - ⚠️ **Changes live data:** creates a real, working API key for the org. **Afterwards:** revoke it: Supabase → table `api_keys` → the newest row (its `prefix` matches the start of the key) → set `revoked_at` to now. **Don't revoke the key the demo laptop's Claude Code uses.**
  - **Steps:**
    1. **Manage** → **Agent access (MCP)** → **Generate MCP key**.
    2. Copy the key into this command (from mcp-setup.md §2) and run it:
       ```bash
       curl -s https://gitadvent-api.vercel.app/mcp \
         -H "Authorization: Bearer <key>" \
         -H "Content-Type: application/json" \
         -H "Accept: application/json, text/event-stream" \
         -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
       ```
    3. Close and reopen the side panel → Manage.
    4. Revoke the key (see above), then run the curl again.
  - **Expected:**
    1. The key appears once, in a code box.
    2. JSON listing the tools (`get_seasons`, `schedule_issue`, …).
    3. The key is gone and the button is back (it's shown only once).
    4. 401 `Invalid or revoked API key`.
  - **If it fails:** Vercel logs for `POST /orgs/prayagxplorer/api-keys`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-M-4 · A non-maintainer is refused**
  - **Account:** Ashutosh-2109 · **Time:** ~5 min
  - **Steps:**
    1. Pro mode as Ashutosh-2109: check there's **no Manage tab**.
    2. Right-click in the side panel → **Inspect** → Console, and run:
       `(await chrome.storage.local.get("session")).session.token`
       Copy the token. It's a login secret: don't paste it into chat.
    3. In a terminal:
       ```bash
       T=<token>
       S=$(curl -s -H "Authorization: Bearer $T" https://gitadvent-api.vercel.app/orgs/prayagxplorer/today | jq -r .season.id)
       curl -s -w "\n%{http_code}\n" -H "Authorization: Bearer $T" https://gitadvent-api.vercel.app/seasons/$S/schedule
       curl -s -w "\n%{http_code}\n" -X POST -H "Authorization: Bearer $T" https://gitadvent-api.vercel.app/orgs/prayagxplorer/api-keys
       ```
  - **Expected:** no Manage tab. Both calls answer **403** `{"code":"forbidden","message":"Only prayagxplorer maintainers can do this"}`, and no key is created.
  - **If it fails:** a 200 is a real security bug: tell Prayag straight away and check `apps/api/src/roles.ts` and the `org_roles` row for Ashutosh-2109.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-M-5 · MCP: the `plan_season` prompt (dry run only)**
  - **Account:** prayagxplorer (Claude Code) · **Time:** ~10 min
  - **Steps:**
    1. Get the season id from `get_seasons`.
    2. In Claude Code type `/mcp__gitadvent__plan_season <season_id>` and add: *"Stop after the dry run. Don't commit anything."*
    3. When it asks to confirm, answer **no**.
    4. Ask for `get_scheduled_issues` again.
  - **Expected:** the prompt loads with the Easy/Medium/Hard rubric. Claude checks what's scheduled, lists and classifies candidates, and calls `bulk_schedule_issues` with `dry_run: true`, then shows a preview and asks for confirmation. After "no", `get_scheduled_issues` is unchanged.
  - **If it fails:** if the slash command isn't offered, run `/mcp` and reconnect. If it commits without asking, report it (the prompt text is in `apps/mcp/src/prompts.ts`).
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-M-6 · MCP: `bulk_schedule_issues` dry run, and duplicate / closed issues are refused**
  - **Account:** prayagxplorer (Claude Code) · **Time:** ~5 min
  - **Steps:**
    1. *"Call bulk_schedule_issues on Winter Season 2026 with dry_run: true for prayagxplorer/VIT.alumni #3 as daily easy on the current day. Show me the raw result."*
    2. After S-P0-9 (Rehearsal A is closed): *"Call schedule_issue for #<A> as daily easy on the current day."*
  - **Expected:**
    1. The preview marks #3 with `DUPLICATE_SCHEDULE` ("already scheduled in this season"). Nothing is written.
    2. Refused with `ISSUE_CLOSED` ("… is closed on GitHub"). Nothing is written.
  - **If it fails:** Vercel logs for `/mcp`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-M-7 · Board tracks and Calendar details (read only)**
  - **Account:** any · **Time:** ~4 min
  - **Steps:**
    1. Pro mode → **Board** → click **Overall**, **Easy**, **Medium**, **Hard**, **Season** in turn.
    2. **Calendar**: look at the past, current and future days.
  - **Expected:**
    1. Each track loads its own ranking. A ghost's Overall count is the sum of its track counts. Equal counts are ranked by who reached them first. Your own row (if you have stars) has a shaded background. 🔥 shows only for streaks **above 1**. A track nobody has stars in shows "No stars yet — be the first!" (likely Season).
    2. Days before today and today are clickable-looking, future days are greyed out, today has a colored border. Each slot shows a star pair: only **your** stars are filled. Season issues aren't on the calendar (by design).
  - **If it fails:** side panel console; Vercel logs for `/seasons/…/leaderboard` and `/calendar`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

### Solo · Low

- [ ] **S-L-1 · Sweep: an expired claim's comment is edited eventually**
  - **Account:** any account without a live daily claim, plus prayagxplorer in Claude Code · **Time:** ~5 min hands-on, then up to **45 min** of waiting. Start it early and do other tests meanwhile.
  - ⚠️ **Changes live data:** reschedules Rehearsal D and posts a comment on it. **Afterwards:** close Rehearsal D on GitHub (see S-L-2); the reset removes the challenge.
  - **Steps:**
    1. In Claude Code: *"schedule_issue prayagxplorer/VIT.alumni #<D> as daily easy, day_number = current_day, claim_duration_minutes = 15. Don't set unlock_at."* (It was deleted in S-M-2, so it can be scheduled again.)
    2. Within a minute it shows in **Today**. **Claim** it. Write down the time.
    3. After 15 min, look at the card and the GitHub badge.
    4. Check the claim comment on GitHub every ~10 min, for up to 30 min after expiry.
  - **Expected:**
    2. The comment says "locked until" 15 min from now. The countdown ticks in `m:ss`.
    3. At expiry the countdown reads `0:00`. Within 60 s the card is claimable again and the badge is back to **🎄 Today** (expiry is computed from the time, not by the sweep).
    4. Within about 30 min of expiry (the sweep runs every 15 min, with jitter), the comment is edited to "⌛ My claim ran out — this issue is free again." with the footer "🎄 Claim expired on GitAdvent". Vercel logs show `[cron] sweep expired 1 claim(s)`.
  - **If it fails:** Vercel → Logs, filter `/cron/sweep`: is it called every 15 min, and does it answer 200? A 401 means `CRON_SECRET` doesn't match. Not on the demo path, so don't block on it.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-L-2 · Closing an issue by hand removes its challenge**
  - **Account:** prayagxplorer · **Time:** ~3 min
  - Run it at the end, once on Rehearsal B (after the dual tests) and once on Rehearsal D (after S-L-1). Release any live claim on it first: claims on a hand-closed issue stay live until they expire (a known gap).
  - ⚠️ **Changes live data:** closes the issue on GitHub. That's the intended clean-up.
  - **Steps:**
    1. On GitHub, open the issue → **Close issue**.
    2. Recent Deliveries → the newest `issues.closed` → Response.
    3. Wait up to 60 s, then look at Pro mode **Today** and the issue page.
  - **Expected:** `{"ok":true,"result":"1 challenge(s) closed"}`. The challenge disappears from Today/Backlog, and the issue page has no GitAdvent badge any more.
  - **If it fails:** Recent Deliveries (non-2xx → Redeliver); Vercel logs `[webhook] issues.closed`.
  - **Result:** B ☐ Pass ☐ Fail · D ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-L-3 · Pages that aren't challenge pages stay untouched**
  - **Account:** any · **Time:** ~2 min
  - **Steps:** open https://github.com/prayagxplorer/VIT.alumni/pulls, a PR page, and the issues list of another repo (e.g. https://github.com/facebook/react/issues).
  - **Expected:** no GitAdvent badges or highlights, and no `[gitadvent]` errors in the GitHub tab console.
  - **If it fails:** GitHub tab console.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **S-L-4 · Reloading the extension keeps you signed in**
  - **Account:** any · **Time:** ~3 min
  - **Steps:** `chrome://extensions` → ↻ on the GitAdvent card → reload the GitHub tab → open the popup.
  - **Expected:** still signed in (no sign-in screen), and the badges are back after the tab reload.
  - **If it fails:** the service worker console.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

---

## Part 2: Dual tests (two GitHub accounts together)

Each test says whether **one person with two Chrome profiles** can do it alone. That works when both GitHub accounts are already signed in, each in its own profile, on one laptop (the demo layout). If the person running it can't sign in to the other account, the account owner has to join.

> D-H-1 → D-H-2 → D-H-3 → D-M-1 → D-H-4 → D-L-2 all use **Rehearsal B** and must run **in that order, back to back**. Finish with S-L-2 on Rehearsal B.
>
> **Set up Rehearsal B first** (prayagxplorer, Claude Code): *"get_season_status for current_day, then schedule_issue prayagxplorer/VIT.alumni #<B> as daily, easy, day_number = current_day. Don't set unlock_at."* Today's slot has already unlocked, so B shows up in **Today** within a minute.

### Dual · P0 Must

- [ ] **D-P0-1 · Both accounts signed in; Manage tab only for the maintainer**
  - **Who:** prayagxplorer + Ashutosh-2109 · **One person, two profiles?** Yes · **Time:** ~5 min
  - **Steps:**
    1. Do S-P0-2 for both accounts, if not done yet. **Ashutosh-2109 had no stored GitHub token on 10 Dec**, so this sign-in is required.
    2. Open Pro mode in both profiles, side by side.
  - **Expected:** each popup header shows its own avatar. Both see the same **Today** list. **Manage** appears for prayagxplorer and **not** for Ashutosh-2109.
  - **If it fails:** service worker console of the failing profile; Vercel logs for `/me`. If Ashutosh sees Manage, that's a bug: check `org_roles`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **D-P0-2 · Full dry run of the demo script, start to finish**
  - **Who:** prayagxplorer (agent + merge) + Ashutosh-2109 (claim + PR) · **One person, two profiles?** Technically yes, but **run it with both presenters**: it rehearses who does what and when. · **Time:** ~30 min
  - ⚠️ **Changes live data:** schedules Rehearsal C, Ashutosh-2109 gets 2 stars, Rehearsal C closes, a test file lands on `main`. **Afterwards:** reset (see Reset before the demo).
  - **Steps:** follow [demo.md](demo.md) → *The script*, steps 0–7, with the windows from *Screens and layout*. Use a stopwatch. **Two changes**, so the stage issue and branch stay untouched:
    - Step 1: in the prompt, replace step 2 of the agent's instructions with *"Use issue #<C> on VIT.alumni. Read it with get_issue_details."* (Other rehearsal issues may be open, so "the issue that isn't scheduled" is ambiguous today.)
    - Step 4: use the compare page for branch **`rehearsal-c`** (`https://github.com/prayagxplorer/VIT.alumni/compare/main...Ashutosh-2109:VIT.alumni:rehearsal-c`), and the PR description `Closes #<C>`.
  - **Expected** (the *Audience sees* lines in demo.md):
    1. The agent shows a dry-run table (`#<C> · easy · day N · unlocks HH:MM IST`), commits after "yes", and reports a `schedule_id`. Nothing changes in window B yet.
    2. Within about a minute of `unlock_at`, #<C> appears in **Today** and gets a **🎄 Today** badge, with no reload.
    3. **Claim**: the comment comes from Ashutosh-2109 with the "🎄 Claimed via GitAdvent · locked until …" footer. The badge says **🎄 Your claim ⏳**.
    4. PR → claim comment edited to "PR #N opened …", the badge says **🎄 PR open**, a **green** star, the popup shows 1 and 🔥1, and the Calendar slot is filled.
    5. Merge (prayagxplorer) → the badge says **🎄 Merged**, a **purple** star, 2 stars in total, both stars on the Calendar.
    6. **Board**: Ashutosh-2109 with 2 stars, highlighted, ranked by the tie rule. **Profile**: "🔥 1 day streak" (the Board shows 🔥 only above 1).
    7. **Manage** (prayagxplorer) lists #<C> among all scheduled challenges, hidden ones included.
    - Write down the total time and each step's time against the plan (about 10 min of stage time).
  - **If it fails:** use the *If it fails* notes under each step in demo.md (Recent Deliveries, Redeliver, editing the PR description, Vercel logs, Ladle fallback). **Don't merge until the green star shows.**
  - **Result:** ☐ Pass ☐ Fail · Total time: ___ · Tester: ___ · Notes: ___

### Dual · High

- [ ] **D-H-1 · A second account can't claim an already-claimed issue**
  - **Who:** Ashutosh-2109 claims, prayagxplorer tries · **One person, two profiles?** Yes · **Time:** ~6 min
  - ⚠️ **Changes live data:** a claim comment on Rehearsal B. **Afterwards:** released at the end of this test.
  - **Steps:**
    1. As **prayagxplorer**: **Today** → **Claim** on Rehearsal B, so the dialog is open. **Don't click "Claim issue" yet.**
    2. As **Ashutosh-2109**: **Claim** Rehearsal B → **Claim issue**.
    3. As **prayagxplorer**, within 60 s: now click **Claim issue** in the open dialog.
    4. prayagxplorer: **Cancel**, wait up to 60 s (or reopen the popup), then look at the B card and the GitHub badge.
    5. As **Ashutosh-2109**: **Release** Rehearsal B. As **prayagxplorer**: look again within 60 s.
  - **Expected:**
    3. The dialog shows the error "Someone else already claimed this issue". No comment from prayagxplorer appears on GitHub.
    4. The card says **Claimed** with Ashutosh-2109's avatar and login and a ⏳ countdown, and has **no Claim button**. The GitHub badge says **🎄 Claimed ⏳ …**.
    5. B goes back to **Today** with a **Claim** button. (Don't claim it: the next test needs B free.)
  - **If it fails:** if both claims went through, that's a serious bug (the DB's partial unique index should stop it): Vercel logs for `/challenges/…/claim`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **D-H-2 · A PR opened before the claim earns the star once it's edited**
  - **Who:** Ashutosh-2109 (PR, claim), prayagxplorer (Recent Deliveries) · **One person, two profiles?** Yes · **Time:** ~8 min
  - Why High: this is the demo's recovery path when the PR star doesn't show.
  - ⚠️ **Changes live data:** an open PR from `rehearsal-b-1`, and 1 star for Ashutosh-2109. **Afterwards:** the PR is closed in D-H-4; the reset removes the star.
  - **Steps:**
    1. Ashutosh-2109, with Rehearsal B **unclaimed**: open a PR from the fork's `rehearsal-b-1` into `prayagxplorer/VIT.alumni:main`, description `Closes #<B>`.
    2. prayagxplorer: Recent Deliveries → newest `pull_request.opened` → Response.
    3. Ashutosh-2109: Pro mode → **Claim** Rehearsal B (default comment).
    4. Ashutosh-2109: **edit the PR description** (add any line, keep `Closes #<B>`) → Save.
    5. prayagxplorer: the newest `pull_request.edited` → Response. Ashutosh: reopen the popup → **Profile**.
  - **Expected:**
    2. `{"ok":true,"result":"#<B> unclaimed"}`. No star.
    5. `{"ok":true,"result":"#<B> pr star"}`. The claim comment is edited to "… PR #N opened — locked until it's merged or closed". The badge says **🎄 PR open**. Ashutosh has one more **green** star.
  - **If it fails:** the `result` text explains it (see S-P0-9). `author isn't a GitAdvent member` → Ashutosh isn't signed in to the extension.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **D-H-3 · Webhook redelivery and repeat edits don't double-award**
  - **Who:** prayagxplorer (Redeliver), Ashutosh-2109 (checks stars, edits the PR) · **One person, two profiles?** Yes · **Time:** ~5 min
  - **Steps:**
    1. Ashutosh-2109: write down the total star count on **Profile**.
    2. prayagxplorer: Recent Deliveries → the `pull_request.edited` delivery from D-H-2 → **Redeliver**. Open the new attempt → Response.
    3. Ashutosh-2109: edit the PR description once more.
    4. prayagxplorer: the newest `pull_request.edited` → Response. Ashutosh: reopen the popup → **Profile**.
  - **Expected:**
    2. `{"ok":true,"duplicate":true}` (same delivery ID, so it's skipped). The Vercel logs show `… duplicate, skipped`.
    4. `{"ok":true,"result":"#<B> pr star already awarded"}`. The star count is **unchanged** from step 1. The claim comment isn't edited again.
  - **If it fails:** a higher star count is a bug: Vercel logs `[webhook]`, and the `stars` table should have one `pr` row for Ashutosh + this challenge.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **D-H-4 · PR closed without merging: claim released, PR star kept**
  - **Who:** Ashutosh-2109 (closes his PR), prayagxplorer (Recent Deliveries) · **One person, two profiles?** Yes · **Time:** ~5 min
  - Run it **after D-M-1**.
  - **Steps:**
    1. Ashutosh-2109: on his PR from `rehearsal-b-1`, click **Close pull request** (not merge).
    2. prayagxplorer: the newest `pull_request.closed` → Response.
    3. Both: look at the claim comment, the B card and badge, and Ashutosh's **Profile** (avatar).
  - **Expected:**
    2. `{"ok":true,"result":"#<B> released"}`.
    3. The claim comment is edited to the generic "🔓 I've released this issue — it's open for anyone again." (there's no PR-specific text yet). Rehearsal B stays **open** on GitHub and is back to **🎄 Today** with a **Claim** button. Ashutosh's **green star is still there** and "Your active claims" no longer lists B.
  - **If it fails:** `no claims held by this PR` means the claim wasn't `pr_linked` to this PR number (check D-H-2 passed). Vercel logs `[webhook]`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

### Dual · Medium

- [ ] **D-M-1 · A PR from someone who isn't the claimer gets no star**
  - **Who:** prayagxplorer opens the PR while Ashutosh-2109 holds the PR-linked claim · **One person, two profiles?** Yes · **Time:** ~6 min
  - Run it **after D-H-3 and before D-H-4**, while Ashutosh's PR is still open.
  - ⚠️ **Changes live data:** a second PR on VIT.alumni. **Afterwards:** close it unmerged (step 4). **Never merge it**: that would close Rehearsal B.
  - **Steps:**
    1. prayagxplorer: on VIT.alumni, **Add file → Create new file** `rehearsal/b-maint.md` → **Create a new branch** `rehearsal-b-maint` → open a PR with description `Closes #<B>`.
    2. prayagxplorer: Recent Deliveries → `pull_request.opened` → Response. Check his own **Profile** (avatar).
    3. Both: check Ashutosh's claim comment on B and the B card.
    4. prayagxplorer: **Close pull request** on his PR (not merge). Check the newest `pull_request.closed`.
  - **Expected:**
    2. `{"ok":true,"result":"#<B> not_claimer"}`. prayagxplorer gets no new star.
    3. Unchanged: still Ashutosh's "PR #N opened" comment (pointing at **his** PR), and B still says **PR open**.
    4. `{"ok":true,"result":"no claims held by this PR"}`. Ashutosh's claim is untouched.
  - **If it fails:** a star for prayagxplorer is a bug: Vercel logs `[webhook]`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **D-M-2 · Each account sees the right leaderboard, calendar and profile**
  - **Who:** both, after D-P0-2 · **One person, two profiles?** Yes · **Time:** ~3 min
  - **Steps:** in both profiles, open **Board → Overall**, **Board → Easy**, **Calendar**, **Profile**.
  - **Expected:** both Boards show the same ranking, with Ashutosh-2109's stars from the dry run. Each viewer's own row is shaded. Calendar and Profile are **per viewer**: prayagxplorer's calendar doesn't show Ashutosh's stars as filled, and each profile shows only its own stars and streak.
  - **If it fails:** side panel consoles; Vercel logs for `/seasons/…/leaderboard`, `/calendar`, `/me`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

### Dual · Low

- [ ] **D-L-1 · Two members click Claim at the same moment**
  - **Who:** both · **One person, two profiles?** **No, needs two people**: the clicks have to land within about a second, which one person can't do across two windows. · **Time:** ~4 min
  - Run it on Rehearsal B **after D-H-4** (B is free again).
  - ⚠️ **Changes live data:** one claim comment on B. **Afterwards:** the winner releases it.
  - **Steps:** both open the Claim dialog on Rehearsal B. Count down "3, 2, 1" and both click **Claim issue** together.
  - **Expected:** exactly **one** claim succeeds, with one comment on GitHub. The other dialog shows "Someone else already claimed this issue" (or the claim is undone with no comment left behind). The winner then clicks **Release**.
  - **If it fails:** two live claims or two lock comments → Vercel logs for `/challenges/…/claim` (the partial unique index on `claims` should make this impossible).
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

- [ ] **D-L-2 · Reclaiming and opening a new PR doesn't give a second PR star**
  - **Who:** Ashutosh-2109 (claim, PR), prayagxplorer (Recent Deliveries) · **One person, two profiles?** Yes · **Time:** ~8 min
  - ⚠️ **Changes live data:** a new claim comment and a PR from `rehearsal-b-2`. **Afterwards:** close the PR unmerged (step 3).
  - **Steps:**
    1. Ashutosh-2109: **Claim** Rehearsal B again. Open a PR from `rehearsal-b-2` with `Closes #<B>`.
    2. prayagxplorer: `pull_request.opened` → Response. Ashutosh: **Profile**.
    3. Ashutosh-2109: **Close pull request** (not merge).
  - **Expected:**
    2. `{"ok":true,"result":"#<B> pr star already awarded"}`. The star count is unchanged (one PR star per member per challenge). The **new** claim comment is edited to "PR #N opened …".
    3. `#<B> released`. B is free again.
  - **If it fails:** Vercel logs `[webhook]`.
  - **Result:** ☐ Pass ☐ Fail · Tester: ___ · Notes: ___

---

## Known gaps: don't test these

These are known and listed in AGENTS.md, or are deliberate. A test would just fail or waste time.

- **Creating or starting seasons on the live DB.** The Manage tab can now start a season (and drafts), but the form and draft list only appear when the org has no active season, and the demo org has one. Don't end or create seasons on the live DB.
- **Reopening an issue.** `issues.reopened` isn't handled.
- **Claims on an issue closed by hand** stay live until they expire. Release the claim before closing an issue (S-L-2).
- **One PR closing several challenge issues.** `pull_requests.challenge_id` keeps only the last one.
- **PR-specific text when a PR closes unmerged.** The comment gets the generic "released" text. D-H-4 expects exactly that.
- **Merging through the agent.** `/mcp/pr-review` `merge_pull_request` stays pending in the default `approval_required` mode, because nothing can set `merge_approvals.status = 'approved'` yet. The migration `20261210000000_pr_merge_agent.sql` **is applied**, so read-only PR-review tools (`get_merge_policy`, the `review_pr` prompt without acting) can be tried for the optional demo extra, but they've never been run against a real PR. Don't merge, close, comment or update policies with it.
- **Auto-merge.** The ⚡ checkbox only stores `auto_merge` and shows "⚡ Auto-merge enabled" on the card. The webhook merge hooks are no-ops, so nothing merges.
- **Waiting for the sweep on stage.** It runs every 15 min with jitter, so the expired comment can lag about 30 min (S-L-1 is Low for that reason).
- **Releasing a PR-linked claim.** There's no **Release** button once a PR is linked (by design). Closing the PR releases it.
- **Clicking a Calendar day.** It does nothing (no handler is wired).
- **🔥 on the Board for a 1-day streak.** The Board shows 🔥 only above 1 (by design). The profile shows any streak.
- **Repo collaborators as maintainers.** Only the personal-account owner (prayagxplorer) or an org `admin` is a maintainer. Repo-level maintain permission isn't checked.
- **The "verified" `maintainer_login` on merge-policy updates** is a typed name, not proof of identity.
- **Mock mode and GitHub highlights.** In mock mode a claim made in the popup doesn't change the badges on GitHub (state is per context). It works with the real API.

---

## Suggested run order for today

Two people: **P** = Prayag (prayagxplorer, has Claude Code, the App settings, Vercel and Supabase) and **A** = Ashutosh (Ashutosh-2109). Times are hands-on estimates.

| block | who | tests | about |
|---|---|---|---|
| **0. Prep** | P + A in parallel | P: open Rehearsal A–D. A: create branches `rehearsal-b-1`, `rehearsal-b-2`, `rehearsal-c`. Both: Prerequisites. | 10 min |
| **1. Solo P0** | in parallel | **P:** S-P0-1, S-P0-2, S-P0-6, S-P0-7, S-P0-8, S-P0-9. **A:** S-P0-2, S-P0-3, S-P0-4, S-P0-5. | ~40 min wall clock |
| **2. Dual P0** (together) | P + A | D-P0-1, then **D-P0-2** (full dry run). Stop and fix anything that fails before going on. | ~35 min |
| **3. Dual High/Medium/Low** (still together) | P + A | Schedule Rehearsal B, then D-H-1 → D-H-2 → D-H-3 → D-M-1 → D-H-4 → D-L-1 → D-L-2 → S-L-2 (close B). Then D-M-2. | ~45 min |
| **4. Solo High** | in parallel | **A:** S-H-1 → S-H-2 → S-H-3, S-H-5. **P:** start **S-L-1** steps 1–2 first (it needs waiting), then S-H-4, S-H-6, S-H-7. | ~25 min wall clock |
| **5. Solo Medium/Low** | in parallel | **P:** S-M-1 → S-M-2 (before S-L-1 if not started yet), S-M-3, S-M-5, S-M-6. **A:** S-M-4, S-M-7, S-L-3, S-L-4. **P:** finish S-L-1, then S-L-2 on Rehearsal D. | ~40 min wall clock |
| **6. Reset** | P (A checks his profile) | **Reset before the demo**, then the checks after it. | ~15 min |

S-L-1 needs Rehearsal D after S-M-2 has removed it. If you start S-L-1 early in block 4, do S-M-1 and S-M-2 first.

**Total time per priority** (person-minutes, as estimated on each test; the two-account tests count once):

| priority | solo | dual | total |
|---|---|---|---|
| **P0 Must** | 59 min (9 tests) | 35 min (2 tests) | **94 min** |
| **High** | 33 min (7 tests) | 24 min (4 tests) | **57 min** |
| **Medium** | 39 min (7 tests) | 9 min (2 tests) | **48 min** |
| **Low** | 13 min hands-on (4 tests) + up to 45 min waiting for S-L-1 | 12 min (2 tests) | **25 min** + waiting |
| **All** | 144 min | 80 min | **224 min** (about 3 h 45 min of person-time; about 3 h 20 min wall clock with the parallel blocks and the reset) |

If time runs short: do all P0, then D-H-2 and S-H-5 (they're the demo's recovery paths), then S-H-6 and S-H-7 (fallbacks). Skip Low.

---

## Reset before the demo

Do this **after the last test** and **on the same side of 18:00 IST as the demo**. The seed puts today's three challenges on the season day that is current when it runs. If you seed before 18:00 and present after 18:00, *Today* will show just one issue (the seeded "tomorrow" one).

### Steps

1. **Close the rehearsal issues on GitHub.** A and C were closed by their merges. Close B and D by hand (S-L-2) if not done. Make sure no rehearsal PR is still open. Leave **#13 open** and **`fix-readme-typos` unmerged with no PR**.
2. **Revoke test MCP keys** from S-M-3 (Supabase → `api_keys` → `revoked_at`). Not the demo laptop's key.
3. **Optional:** delete the stray test comments on #2 and #11 (S-H-1 to S-H-3). The comment author does this on GitHub: **⋯ → Delete**.
4. **Prayag**, from the repo root with the root `.env`:
   ```bash
   pnpm seed:demo --reset        # asks "Delete them and re-seed? [y/N]": answer y
   # or, without the prompt:
   pnpm seed:demo --reset --yes
   ```
   This is option **(a) clean slate** from demo.md (recommended): Ashutosh-2109 starts at 0 stars and the streak goes 0 → 1 on stage. Option (b), a plain `pnpm seed:demo`, keeps every test challenge and star too (Rehearsal A and C would show as *Merged*, and prayagxplorer would be on the Board). Use it only if you want the 🔥2 streak story and accept that clutter.
5. If you rehearse or test anything after the reset, run the same command again.

### What `pnpm seed:demo` does and doesn't reset

Checked in `packages/core/scripts/seed-demo.ts`:

| | `pnpm seed:demo` | `pnpm seed:demo --reset` |
|---|---|---|
| Season "Winter Season 2026" | moved so today is the same season day again (`starts_on` = today − 3 in IST), status `active`, 10 days, 18:00 | same |
| Seeded challenges #1–#12 | upserted: day, difficulty, unlock time, status and ⚡ put back (undoes Manage-tab edits and removals) | deleted and re-created |
| Other challenges in the season (#13, Rehearsal A–D) | **kept as they are** | **deleted** |
| Claims and stars of real members (Ashutosh-2109, prayagxplorer) in this season | **kept** | **deleted** |
| Ghost claims and stars | rewritten to match the plan | rewritten |
| Members, `org_roles` (prayagxplorer = maintainer, Ashutosh-2109 = member), org and repo rows | upserted | upserted |
| `api_keys`, `github_tokens` (sign-ins), `webhook_deliveries`, `merge_*` tables | not touched | not touched (`pull_requests` rows stay, with their challenge link cleared) |
| **Anything on GitHub**: comments, PRs, merged code, closed issues, branches | **not touched** | **not touched** |

Other things to know:

- A seeded issue (#1–#12) that is **closed on GitHub** is skipped, with a `⚠️ skipping #N` line. That's why no test may merge a PR that closes one of them.
- The script stops if the fake `vit-chapter` fixture org is on the DB (it then needs `--delete-fixture-org`).
- `--unlock-in N` makes the spare issue (#7 per demo.md) unlock N minutes after seeding: the stage fallback if the agent fails.

### Check after reseeding

- [ ] The script's final table: the **today** slot has one easy, one medium and one hard issue (#1, #5, #9 per demo.md). There's **no** `⚠️ … has a live claim` line and **no** `⚠️ skipping #N` line.
- [ ] Claude Code: `get_scheduled_issues` lists #1–#12 only (**no #13**, no rehearsal issues). `list_open_issues` shows **#13 open**, and no rehearsal issue is still open.
- [ ] Both profiles (reopen the popup or panel): **Today** = 3 cards, **Backlog** with ghost *Merged* / *PR open* badges, **Season** = #11 and #12, **Board → Overall** = only the 3 ghosts.
- [ ] Ashutosh-2109 → **Profile**: 0 stars, "No active claims". prayagxplorer → **Profile**: "No active claims".
- [ ] prayagxplorer → **Manage**: the table loads, with hidden rows marked 🔒.
- [ ] The VIT.alumni issues list shows the 🎄 badges (S-P0-4 quick look).
- [ ] S-P0-1 curls still pass. `claude mcp list` still shows `gitadvent` connected.
- [ ] Ashutosh-2109's fork still has `fix-readme-typos`, with no PR opened from it.
- [ ] The current time is not between 17:50 and 18:10 IST, and the demo will be on the same side of 18:00.

---

## Results summary

| ID | title | priority | solo / dual | pass / fail | tester |
|---|---|---|---|---|---|
| S-P0-1 | API health and auth gates | P0 | solo | | |
| S-P0-2 | Install and sign in (each account) | P0 | solo | | |
| S-P0-3 | Popup and Pro mode, every tab | P0 | solo | | |
| S-P0-4 | Content script highlights, in-page navigation | P0 | solo | | |
| S-P0-5 | Side panel drives the GitHub tab | P0 | solo | | |
| S-P0-6 | MCP connected, read-only tools | P0 | solo | | |
| S-P0-7 | Schedule over MCP, unlock 2 min ahead | P0 | solo | | |
| S-P0-8 | Claim (default comment), countdown, release | P0 | solo | | |
| S-P0-9 | First live webhook: PR star and merge star | P0 | solo | | |
| S-H-1 | Custom comment text keeps the footer | High | solo | | |
| S-H-2 | Claim limit 1 daily + 1 season | High | solo | | |
| S-H-3 | Renew a season claim, release both | High | solo | | |
| S-H-4 | Manage tab shows hidden challenges | High | solo | | |
| S-H-5 | Sign out and sign back in | High | solo | | |
| S-H-6 | Fallback: Ladle gallery | High | solo | | |
| S-H-7 | Fallback: mock mode | High | solo | | |
| S-M-1 | Manage: edit day and difficulty | Medium | solo | | |
| S-M-2 | Manage: remove, refusal with stars | Medium | solo | | |
| S-M-3 | Manage: Generate MCP key | Medium | solo | | |
| S-M-4 | Non-maintainer refused (403) | Medium | solo | | |
| S-M-5 | MCP `plan_season` prompt (dry run) | Medium | solo | | |
| S-M-6 | MCP dry run, duplicate and closed refused | Medium | solo | | |
| S-M-7 | Board tracks and Calendar details | Medium | solo | | |
| S-L-1 | Sweep edits an expired claim's comment | Low | solo | | |
| S-L-2 | Closing an issue by hand removes its challenge | Low | solo | | |
| S-L-3 | Non-challenge pages untouched | Low | solo | | |
| S-L-4 | Extension reload keeps sign-in | Low | solo | | |
| D-P0-1 | Both signed in, Manage only for maintainer | P0 | dual (2 profiles OK) | | |
| D-P0-2 | Full demo dry run | P0 | dual (both presenters) | | |
| D-H-1 | Second account can't claim a claimed issue | High | dual (2 profiles OK) | | |
| D-H-2 | PR before claim, star after edit | High | dual (2 profiles OK) | | |
| D-H-3 | Redelivery and edits don't double-award | High | dual (2 profiles OK) | | |
| D-H-4 | PR closed unmerged: released, star kept | High | dual (2 profiles OK) | | |
| D-M-1 | PR from a non-claimer gets no star | Medium | dual (2 profiles OK) | | |
| D-M-2 | Each account's Board, Calendar, Profile | Medium | dual (2 profiles OK) | | |
| D-L-1 | Simultaneous claim race | Low | dual (needs 2 people) | | |
| D-L-2 | Reclaim + new PR, no second PR star | Low | dual (2 profiles OK) | | |
