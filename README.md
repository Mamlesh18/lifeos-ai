# LifeOS

A personal app for notes, gym, diet and finance. A single Next.js app (website and API together)
deployed on Vercel, with MongoDB Atlas for storage. Installed as a PWA on desktop and phone.

| App | Status |
|---|---|
| Notes (weekly tasks) | done (port of `reference/notepad/`) |
| Gym tracker | done |
| Diet tracker | done |
| Finance tracker (Axis + ICICI via Gmail) | done (email alerts); SMS forwarding planned |

## Setup

```bash
npm install
cp .env.example .env   # then fill it in
npm run dev            # http://localhost:3000
```

Environment variables (set the same ones in Vercel → Project → Settings → Environment Variables):

| Name | What |
|---|---|
| `MONGODB_URL` | MongoDB Atlas connection string (database `lifeos` is used) |
| `APP_PASSWORD` | Login password. Quote it if it contains `#` |
| `SESSION_SECRET` | Long random string that signs the login cookie |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (+ `_2`) | Google OAuth web clients for Gmail (read-only) |
| `TOKEN_SECRET` | Encrypts stored Gmail tokens. Must match between local and Vercel |
| `CRON_SECRET` | Guards `/api/finance/cron`, called hourly by the Vercel schedule in `vercel.json` |
| `SMS_SECRET` | Guards `/api/finance/sms`, where the phone forwards bank SMS |
| `UPSTOX_API_KEY`, `UPSTOX_API_SECRET` | Optional: Upstox app for live holdings on /finance/investments |

## Bank SMS forwarding

For accounts that don't email every transaction (e.g. ICICI savings UPI debits), forward bank SMS to the deployed app:

- **URL:** `POST https://<your-app>.vercel.app/api/finance/sms`
- **Auth:** header `Authorization: Bearer <SMS_SECRET>` (or `?key=<SMS_SECRET>` if the app can't set headers)
- **Body:** JSON `{"text": "<sms text>", "from": "<sender>"}` (plain text also works)

**Android:** install an SMS-to-webhook forwarder app, add a filter for the bank sender IDs (contains `ICICI` / `AXIS`), and set the URL, header and JSON body above.
**iPhone:** Shortcuts → Automation → Message → Sender contains `ICICI` → Run Immediately → *Get Contents of URL* (POST, JSON body with the message content and sender, header as above).

A payment that arrives by both SMS and email is saved once. SMS that look like transactions but can't be read land in Finance → Accounts → Needs review.

## Investments

`/finance/investments` combines:

- **Upstox** (live): create an app at https://account.upstox.com/developer/apps with redirect URL
  `https://<your-site>/api/finance/upstox/callback`, then on the page use Sources → Upstox → Set up (key and
  secret are stored encrypted; `UPSTOX_API_KEY` / `UPSTOX_API_SECRET` env vars also work). Upstox tokens expire
  at 3:30 AM IST, so log in again on days you want fresh stock prices.
- **CAS statement**: upload the monthly CDSL consolidated statement PDF (password-protected ones too). It is
  parsed in memory (never stored), previewed, then replaces the previous statement's holdings. Costs you
  corrected by hand are kept. Local copies belong in `cams/`, which is gitignored.
- **Manual** holdings (digital gold, smallcase, crypto) added on the page.

Mutual funds and ETFs with an ISIN are re-priced from AMFI's public NAV file at most every 6 hours.

## Install as an app

- **Windows (Edge / Chrome):** open the site → install icon in the address bar (or ⋯ → Apps → Install).
- **Android (Chrome):** ⋮ → Add to Home screen / Install app.
- **iPhone (Safari):** Share → Add to Home Screen.

## Structure

```
src/app/(apps)/   pages: home, notes, gym, diet, finance (share the nav layout)
src/app/api/      API routes (serverless functions on Vercel)
src/app/login/    password page
src/lib/          db connection, auth
src/proxy.ts      requires login for every page and API route
reference/        the original Python/Tkinter Weekly Notes app
```
