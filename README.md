# FillIndia

A travel tracker for exploring India one short trip at a time. The catalogue has **407 two- and three-day trips** across all 28 states and 8 union territories. Each trip is a zone on an SVG map of India: tick a trip as done and its zone fills with that trip's colour.

Anyone can explore the map and the trips. **Sign in with Google** to tick off trips. Each account has its own private progress.

- **Overview** (`/`): your overall progress and progress by region.
- **Trip map** (`/map`): the interactive map next to a checklist grouped by state, with search and a To do / Done filter. Clicking a zone toggles it (with Undo), and hovering shows the trip name. Zoom buttons help with small states.
- **All trips** (`/trips`): search by place, state or any stop in the day plans, and filter by:
  - **When are you going?**: any month or "this month". Built from _Best Months to Go_, so "Oct–Mar" covers Oct to Mar and tips like "(Jul–Sep for waterfalls)" count too.
  - **Trip length**: weekend (2 days), 2–3 days, or 3+ days.
  - **Interests** (pick several): heritage and forts, temples and spiritual, hills and nature, waterfalls, wildlife and birds, beaches and islands, adventure and remote, villages and culture. These are matched from each trip's description; see `THEMES` in `src/features/trips/utils/trip-facets.ts` to tune them.
  - **Region** and **state** (a state implies its region), and **done / not done** when signed in.

  Active filters show as removable chips, and everything is kept in the URL, so a filtered list can be bookmarked or shared.

- **Surprise me** (`/trips/random?<filters>`): a second submit button in the filter form, so it picks a random trip from whatever is selected right now, even before you press Show trips. If nothing matches, you're taken back to the list with your filters kept and a note saying why. The home page's Surprise me picks a trip that's good this month and that you haven't done yet.
- **Share** (`/settings/sharing`): turn on a public profile at `/u/<username>`, create a private link at `/s/<token>`, and download or share your map as an Instagram Story, post or square image.
- **Trip detail** (`/trips/KA-02`): duration, best season, stops, a cropped map of the state with the trip highlighted, and a completion toggle.

## Quick start

Requires Node.js 24 or later.

```bash
npm install
npm run dev          # http://localhost:3000
```

Without any configuration the site runs with sign-in turned off: you can browse everything, but nothing can be saved. To sign in locally, set up Google sign-in (see [Setup](#setup)). Users and progress can live in a local file (`PROGRESS_STORE=file`, `data/progress.json`, git-ignored). Deployments use Supabase.

### Testing locally without signing in

Set `DEV_AUTO_SIGN_IN_EMAIL=you@example.com` in `.env.local`. While `npm run dev` runs, every request is signed in as that account, with no Google sign-in needed. If an account with that email already exists (for example from signing in on the live site with the same Supabase project), it uses that account and its data. Otherwise it creates a placeholder account, which your first real Google sign-in with that email takes over, so your test progress isn't lost. The account menu shows "Signed in automatically". Only `npm run dev` uses it: tests and local production builds ignore it, and a Vercel build fails if it's set there.

If local requests to Supabase or Google fail with `fetch failed` (common behind corporate HTTPS inspection), set `NODE_USE_SYSTEM_CA=1` (for example `setx NODE_USE_SYSTEM_CA 1` on Windows, then open a new terminal) so Node trusts the system certificate store.

## Data: Excel is the source, JSON is the database

| File                                                 | Role                                                                     |
| ---------------------------------------------------- | ------------------------------------------------------------------------ |
| `data-source/India_Exploration_Master_Tracker.xlsx`  | Trip catalogue: region, state, circuit, places, duration, season         |
| `data-source/India_Trip_Map_Colour_List.xlsx`        | Each trip's map colour                                                   |
| `src/features/trips/data/catalog.json`               | **Generated** from the two workbooks. Do not edit by hand                |
| `src/features/trip-map/data/india-map.json`          | Map geometry: trip outlines, state borders, label positions, inset boxes |
| Supabase tables `app_users`, `user_trip_completions` | Accounts and each account's completed trips (deployments)                |
| `data/progress.json`                                 | Accounts and progress when running locally with the file store           |

After editing the workbooks, regenerate the catalogue:

```bash
npm run data:import
```

Columns are matched by header name, so adding or reordering columns in Excel is safe. Required columns include **Best Months to Go** and **Visit Sequence (in order, day by day)**, whose lines must look like `Day 1: Stop A → Stop B` (`Day 3 (optional): …` is allowed). The import validates every row (ID format, colour, places count, duplicates) and fails with row numbers if something is wrong. Rows whose **Status** is `Completed` in the tracker are also merged into `data/progress.json` (file store only). They belong to no account until the first account signs in and adopts them. With Supabase, tick them in the app. Existing progress is never overwritten.

To add or change a trip, keep the Excel row and the map geometry in step: the trip needs an outline in `india-map.json` with the same ID. `npm test` checks that the two files match.

## Scripts

| Command                           | What it does                                          |
| --------------------------------- | ----------------------------------------------------- |
| `npm run dev`                     | Development server                                    |
| `npm run build`                   | Production build                                      |
| `npm run start`                   | Run the production build (after `npm run build`)      |
| `npm run lint` / `npm run format` | ESLint / Prettier                                     |
| `npm run typecheck`               | Generate route types and run `tsc`                    |
| `npm test`                        | Unit and integration tests (Vitest)                   |
| `npm run test:e2e`                | Browser tests (Playwright; run `npm run build` first) |
| `npm run data:import`             | Regenerate the catalogue from Excel                   |

## Setup

### 1. Supabase (database)

1. In the Supabase dashboard open **SQL Editor → New query** and run each file in `supabase/migrations/` in order: first `20261229000000_trip_completions.sql`, then `20261230000000_google_users.sql`, then `20261231000000_sharing.sql`. They create the tables with Row Level Security on and no public access. Only the app server, using the secret key, can read or write them.
2. In **Project Settings → API Keys**, copy the project URL and a **secret** key (`sb_secret_…`). Do not use the publishable key.

### 2. Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), select or create a project, configure the **OAuth consent screen** (app name "FillIndia", scopes `openid`, `email`, `profile`), and publish it so any Google account can sign in.
2. Go to **Credentials → Create credentials → OAuth client ID**, choose **Web application**, and add these **Authorized redirect URIs**:
   - `http://localhost:3000/api/auth/callback`
   - `https://fillindia.vercel.app/api/auth/callback` (your production URL)
3. Copy the client ID and client secret.

### 3. Environment variables

Put these in `.env.local` for local development, and add the same values in **Vercel → Project → Settings → Environment Variables** (with `APP_URL` set to the production URL there). Then redeploy.

```bash
APP_URL=http://localhost:3000
GOOGLE_CLIENT_ID=....apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
SESSION_SECRET=<32+ random characters: openssl rand -base64 48>
PROGRESS_STORE=supabase
SUPABASE_URL=https://<your-project>.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
```

A production build (`npm run build`, and Vercel) **fails on purpose** if the Google or session variables are missing, so a deployment can never go live with sign-in broken.

### 4. Keep Supabase awake

Supabase pauses free projects after 7 days without activity. `vercel.json` schedules a **Vercel Cron Job** that calls `/api/cron/keep-alive` once a day (03:17 UTC, 08:47 IST). That endpoint makes one real database query. Cron jobs run only on the production deployment.

- In Vercel, add `CRON_SECRET` (16+ random characters). Vercel then sends it automatically, and the endpoint rejects anyone else. Without it, the endpoint stays open, which is harmless because it only does a read.
- Check runs under **Vercel → Project → Settings → Cron Jobs** (or the logs). A failed ping returns 503, so it shows up as a failed run.

### 5. Check it

`/api/health` should return `{"status":"ok"}`. Click **Sign in**, choose your Google account, and you should come back to the page you started on, signed in.

With `.env.local` set up, `npm test` also runs a live check against your Supabase project. It creates two throwaway accounts (Google IDs `fillindia-live-test-…`) and deletes them afterwards, together with their progress.

## Environment

All variables are server-only. See `.env.example`.

| Variable                 | Default                 | Purpose                                                                                   |
| ------------------------ | ----------------------- | ----------------------------------------------------------------------------------------- |
| `APP_URL`                | `http://localhost:3000` | Public site URL, used for the Google redirect URI                                         |
| `GOOGLE_CLIENT_ID`       |                         | Google OAuth client ID (required in production)                                           |
| `GOOGLE_CLIENT_SECRET`   |                         | Google OAuth client secret (required in production)                                       |
| `SESSION_SECRET`         |                         | Signs session cookies, 32+ characters (required in production)                            |
| `DEV_AUTO_SIGN_IN_EMAIL` |                         | Local dev only: `npm run dev` signs you in as this email automatically. Refused on Vercel |
| `CRON_SECRET`            |                         | Protects `/api/cron/keep-alive`. Vercel sends it to cron jobs automatically               |
| `PROGRESS_STORE`         | `file`                  | `supabase` for deployments, `file` for a local JSON file                                  |
| `SUPABASE_URL`           |                         | Supabase project URL (required when `PROGRESS_STORE=supabase`)                            |
| `SUPABASE_SECRET_KEY`    |                         | Supabase secret key (required when `PROGRESS_STORE=supabase`)                             |
| `PROGRESS_FILE_PATH`     | `data/progress.json`    | File store location                                                                       |
| `LOG_LEVEL`              | `info`                  | `debug`, `info`, `warn` or `error`                                                        |

## Running in production

```bash
npm run build
npm run start        # http://localhost:3000
```

`/api/health` reports whether the server is up and the progress store is reachable.

**Accounts.** Sign-in uses Google (OAuth authorization code flow with PKCE). After Google confirms who you are, the server sets a signed, httpOnly session cookie for 30 days, and **Sign out** clears it. Rotating `SESSION_SECRET` signs everyone out. Each account sees and changes only its own progress. The user ID always comes from the verified session, never from the request.

The file store (`PROGRESS_STORE=file`) only works on a single server with a persistent disk. It does not work on Vercel; use Supabase there.

## Sharing

Everything is **off by default**. On **Share my map** (account menu or the map page), a signed-in user can:

- **Public profile** at `/u/<username>`. Pick a username (3–20 lowercase letters, numbers or `_`; some words are reserved), optionally a display name, and choose whether to show your Google photo and the list of trips with dates. The page shows your filled map, counts and progress by region. **Your email is never shown.**
- **Private link** at `/s/<token>`. It's unguessable (256-bit) and works even if the profile isn't public. **Make a new link** cuts off the old one at once, and **Turn off** removes it.
- **Instagram images**: Story 1080×1920, Post 1080×1350 and Square 1080×1080, drawn on the server from the real map. On phones, **Share** opens the share sheet, so the image can go straight into Instagram. **Download** saves it. The footer shows your public profile URL, never the private link.
- **Link previews**: pasting either link into WhatsApp, iMessage or X shows a 1200×630 image of the map.

Shared pages are `noindex` (meant for sharing, not search). The trip list and photo follow your toggles on both kinds of link.

## API

| Method   | Path                    | Body                          | Result                                                                                     |
| -------- | ----------------------- | ----------------------------- | ------------------------------------------------------------------------------------------ |
| `GET`    | `/api/auth/login`       | `?returnTo=/map`              | Redirects to Google sign-in                                                                |
| `GET`    | `/api/auth/callback`    |                               | Google redirects here; signs in and returns to `returnTo`                                  |
| `GET`    | `/api/auth/session`     |                               | `{ data: { user, signInAvailable } }` (`user` is null when signed out)                     |
| `POST`   | `/api/auth/logout`      |                               | Signs out (clears the session cookie)                                                      |
| `GET`    | `/api/me/sharing`       |                               | `{ data: { handle, profilePublic, shareToken, publicName, showPhoto, showTrips } }`        |
| `PUT`    | `/api/me/sharing`       | any of those fields           | Updates your settings (409 if the username is taken)                                       |
| `POST`   | `/api/me/sharing/link`  |                               | Creates or replaces your private link                                                      |
| `DELETE` | `/api/me/sharing/link`  |                               | Turns your private link off                                                                |
| `GET`    | `/api/me/share-image`   | `?format=story\|post\|square` | Your map as a PNG                                                                          |
| `GET`    | `/api/progress`         |                               | `{ data: { completedTripIds, updatedAt } }` for the signed-in user                         |
| `GET`    | `/api/progress/:tripId` |                               | `{ data: { tripId, completed, completedAt } }`                                             |
| `PUT`    | `/api/progress/:tripId` | `{ "completed": true }`       | `{ data: { tripId, completed, completedAt } }`                                             |
| `GET`    | `/api/cron/keep-alive`  |                               | Daily Supabase ping for Vercel Cron (needs `Authorization: Bearer <CRON_SECRET>` when set) |
| `GET`    | `/trips/random`         | same params as `/trips`       | 303 to a random matching trip, or back to the list with `surprise=none` if none match      |
| `GET`    | `/api/health`           |                               | `{ status, checks }` (503 if the store is unreachable)                                     |

The progress endpoints need a signed-in session and return 401 otherwise. Errors use the same shape, `{ error: { code, message } }`, with 400, 401, 403, 404, 409, 413, 415, 500 or 503 (database unreachable). `PUT` is idempotent. Marking a trip done twice keeps the first completion time.
