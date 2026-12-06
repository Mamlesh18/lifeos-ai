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
