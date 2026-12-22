# CodeVerse on Vercel

Deploy from the repository root with the Vite preset, npm run build and dist output. Keep the api directory in the deployment source. The [Node function](https://vercel.com/docs/functions/runtimes/node-js) handles authentication, GitHub reads and streamed assistant responses at /api/codeverse. Static hosting alone supports anonymous exploration.

## Configure production

1. Choose one canonical HTTPS domain in Vercel. Redirect other domains there. The gateway rejects mismatched hosts. Sign-in returns to the landing page.
2. Register a [GitHub App](https://github.com/settings/apps/new) with the production homepage and callback `https://YOUR-DOMAIN/api/codeverse` exactly. Use the [web authorization flow](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app) with expiring user tokens. Disable webhooks. Request read-only Contents, Pull requests and Metadata. Start with installation restricted to your account and install on selected repositories. For other accounts to install the app, enable installation by other accounts when ready.
3. Create a dedicated regional [Upstash Redis](https://upstash.com/docs/redis/features/restapi) database near the function. Use its primary REST endpoint and read/write token. Avoid eviction of active sessions and quota keys. Use separate databases for separate environments.
4. Add the following variables in Project Settings → Environment Variables for **Production only**. Mark secrets sensitive. Keep personal tokens, CODEVERSE_TOKEN, CODEVERSE_REPO and all VITE_ secrets out of Vercel. Avoid sharing production credentials with previews or untrusted builds.

| Variable | Value |
| --- | --- |
| CODEVERSE_ORIGIN | https://YOUR-DOMAIN with no trailing slash |
| GITHUB_CLIENT_ID | GitHub App client ID |
| GITHUB_CLIENT_SECRET | Newly generated client secret |
| CODEVERSE_SESSION_KEY | Independent random 32-byte secret in 64 hexadecimal characters |
| KV_REST_API_URL | HTTPS REST endpoint on *.upstash.io, supplied by the Vercel integration |
| KV_REST_API_TOKEN | Database REST token, supplied by the Vercel integration |
| AI_ENABLED | true to enable the assistant |
| GROQ_API_KEY | Fresh production-only Groq key |
| GROQ_MODEL | Optional, defaults to openai/gpt-oss-120b |

Connect the database as Sensitive for Production only. Without the marketplace integration, use UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN together instead of the KV pair.

Generate the session key directly into the clipboard in PowerShell on a trusted machine. Clear clipboard history after use or use a password manager to generate the value.

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
```

5. Review the AI budget settings in .env.example and configure provider spending limits and Vercel firewall rate limits before opening access. Redeploy after changing variables. Setting AI_ENABLED=false and redeploying disables the assistant. Revoke any exposed credentials at their provider immediately.

## Verify

- Run npm test, npm run build and node tests/hosted-browser.js. The hosted tests simulate external services. They cannot verify credentials or production routing.
- On the canonical domain, GET /api/codeverse?action=session should return an empty JSON object while signed out. Confirm GitHub login returns to the site, a public import shows the GitHub quota and a public file question streams an answer with a working citation.
- Check authorized private access with a non-sensitive test repository. Confirm AI refuses private snapshots, including comparisons. Sign out and verify a fresh session is anonymous. Test a second account without repository access.
- Keep request bodies, cookies, authorization headers and OAuth callback query strings out of application logs and analytics. Restrict access to infrastructure logs.

## Security and limits

The server exchanges a one-use login challenge with PKCE. The browser receives an opaque Secure HttpOnly host cookie. Session records containing GitHub tokens are encrypted in Redis and expire within four hours. Logout deletes the session. Reauthorize after expiration. Rotating the session key invalidates existing sessions. Revoke GitHub access from GitHub settings if needed.

Anonymous imports use GitHub directly. Signed-in reads use each user's own GitHub authorization. Redis coordinates throttling and assistant quotas across instances. A Redis outage blocks protected operations. Hosted AI always excludes private repositories, even if local configuration allows them. Public questions and selected evidence go to Groq. Never paste confidential material into questions.

Authenticated reads are capped at 4.2 MB per response. AI rechecks public visibility and fetches the selected snapshot evidence on demand, consuming GitHub quota. Truncated trees, trees over 8 MB or 30,000 entries and files over 300 KB can limit analysis. Test large repositories and streaming on the actual Vercel plan before launch.
