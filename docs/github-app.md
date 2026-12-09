# GitHub App setup (Dev A, one time)

Create it at **GitHub → Org settings → Developer settings → GitHub Apps → New**.

- **Name:** GitAdvent (append your chapter name if the name is taken)
- **Callback URL:** `https://<extension-id>.chromiumapp.org/`. Check "Request user authorization (OAuth) during installation".
- **Expire user authorization tokens:** on. Tokens last 8h and refresh automatically.
- **Webhook URL:** `https://<api-deploy>/webhooks/github`. For local work, use a https://smee.io channel and run `npx smee -u <channel> -t http://localhost:8787/webhooks/github`.
- **Webhook secret:** a random string, stored as `GITHUB_WEBHOOK_SECRET`.

**Repository permissions**

| permission | access | why |
|---|---|---|
| Issues | read & write | claim comments (posted as the member), issue status |
| Pull requests | read & write | linked PRs for stars; future auto-merge |
| Contents | read & write | future auto-merge (requested now so orgs don't have to reinstall) |
| Metadata | read | required |

**Organization permissions:** Members, read. We use it to detect maintainers.

**Events to subscribe to:** Pull request, Issues, Installation, Installation repositories.

After creating the app:
1. Generate a private key and set `GITHUB_APP_PRIVATE_KEY` (newlines escaped as `\n`).
2. Copy the App ID, Client ID and Client secret into `.env`. Also put the Client ID in `apps/extension/.env` as `VITE_GITHUB_CLIENT_ID`.
3. Install the app on the chapter org and choose the project repos.

## Pinning the extension ID

The OAuth callback URL includes the extension ID. Pin it so the ID is the same on every machine:

```bash
openssl genrsa 2048 > extension-key.pem          # keep this file private, never commit it
openssl rsa -in extension-key.pem -pubout -outform DER | base64 -w0
```

Put the base64 output in `EXTENSION_KEY` in `apps/extension/.env`, rebuild, and read the ID from chrome://extensions. Use that ID in the callback URL above.
