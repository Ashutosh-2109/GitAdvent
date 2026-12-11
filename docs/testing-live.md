# Testing GitAdvent live (teammates)

This build talks to the real API at https://gitadvent-api.vercel.app and the live
"Winter Season 2026" on https://github.com/prayagxplorer/VIT.alumni/issues.
Claiming posts a **real comment from your GitHub account** on the issue, and
releasing edits that comment.

- Extension ID (pinned, the same on every machine): `ccjlomdhaabkchcnffommkcgkeeklhpj`
- GitHub App callback URL: `https://ccjlomdhaabkchcnffommkcgkeeklhpj.chromiumapp.org/`

## Install

1. Get `gitadventextension-<version>-chrome.zip` from Prayag and unzip it into a folder you'll keep,
   e.g. `~/gitadvent-extension/`. Chrome loads it from that folder, so don't delete it.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the unzipped folder (the one that contains `manifest.json`).
5. Check that the ID on the GitAdvent card is `ccjlomdhaabkchcnffommkcgkeeklhpj`. If it isn't, sign-in won't work; see Troubleshooting.
6. Pin it: puzzle-piece icon in the toolbar → pin **GitAdvent**.

## Try it

1. Click the GitAdvent icon → **Sign in with GitHub**. Approve the GitAdvent app on GitHub's screen.
2. Open https://github.com/prayagxplorer/VIT.alumni/issues. Challenge issues get a highlight and a badge
   (Today / Backlog / Season / Claimed / PR open), with a countdown on claimed ones.
3. In the popup, click **Pro mode ⇥**. The side panel opens next to GitHub.
4. **Claim** an issue in the Today tab. You can add your own text, and the GitAdvent footer is always appended.
   Check that the comment appears on the issue under your account and that the badge changes to "Your claim".
5. **Release** it. The comment changes to "released" and the issue is free again.
6. Optional: claim a Season issue (Season tab) and **Renew** it. The deadline in the comment moves forward.

Limits: one live daily claim and one live season claim per person. Someone else's claim blocks an issue
until it's released or expires. Merged and PR-open issues can't be claimed.

## Updating to a new build

1. Delete the contents of your extension folder and unzip the new zip into the **same** folder.
2. On `chrome://extensions`, click the reload icon (↻) on the GitAdvent card.
3. Reload any open github.com tabs.

You stay signed in across updates.

## Troubleshooting

| symptom | cause / fix |
|---|---|
| GitHub shows **"The redirect_uri is not associated with this application"** | The GitHub App's callback URL doesn't match the extension ID. It must be exactly `https://ccjlomdhaabkchcnffommkcgkeeklhpj.chromiumapp.org/`. Also check the card on `chrome://extensions` shows that ID. |
| Today tab is empty or shows yesterday's issues | Challenges unlock at **18:00 IST** each day. Before that you see the previous day plus the backlog. |
| "Your GitHub sign-in expired, sign in again" | Sign out (Pro mode → click your avatar, top right) and sign in again. Your stored GitHub token is missing or couldn't be refreshed. |
| "GitHub didn't accept the claim comment, so the claim was undone" | GitHub refused the comment, e.g. the app isn't installed on the repo or you revoked it. Nothing was claimed. Tell Prayag. |
| "Someone else already claimed this issue" | Correct. Pick another one, or wait for it to be released or expire. |
| Anything else (500s, "Something went wrong") | Check the Vercel runtime logs: vercel.com → project **gitadvent-api** → **Logs**. Filter by the route (e.g. `/challenges`). |
| No highlights on github.com | Reload the tab. Make sure you're signed in (the content script only shows challenges to signed-in users). |
