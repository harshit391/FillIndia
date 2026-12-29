# Architecture

## Layout

```text
data-source/                 Excel workbooks (source of truth for the catalogue)
scripts/                     import-excel.mjs (Excel → JSON)
supabase/migrations/         SQL for the database tables (run once each, in order, in Supabase)
src/
├── app/                     Routes only: pages compose feature components
│   ├── api/auth/            login → Google, callback, session, logout
│   ├── api/progress/        GET list, GET/PUT one trip (signed-in user only)
│   ├── api/health/          Liveness + store check
│   ├── map/                 Interactive map (fully prerendered)
│   ├── trips/               Catalogue list + [tripId] detail (407 prerendered pages)
│   ├── sign-in/             Sign-in page and sign-in error messages
│   └── trip-not-found/      Static 404 target for the proxy
├── features/
│   ├── trips/               Catalogue: schema, generated JSON, lookups, search, cards
│   ├── trip-map/            Map geometry, server SVG, client canvas, checklist
│   ├── progress/            Progress schemas, stats, API client, query hooks
│   └── auth/                Session schema, safe return paths, session hook, sign-in button, user menu
├── server/
│   ├── auth/                session (JWT cookie), oauth-cookies (state/PKCE), require-user
│   ├── integrations/        google/oauth (code exchange + ID token check), supabase/client
│   ├── repositories/        Interfaces + Supabase and JSON-file implementations
│   ├── services/            progress-service: progress and sign-in rules, picks the repositories
│   └── lib/                 API helpers (errors, validation, request IDs), logger
├── shared/                  UI primitives, layout, providers, cn()
├── env.ts                   Validated server environment
└── proxy.ts                 Real 404 for unknown trip IDs
```

Dependency direction: `app → features → server/services → server/repositories → Supabase or file system`. Client components never import `server/*`. Server-only modules start with `import "server-only"`, so importing one from the browser fails the build.

## Accounts and sign-in

FillIndia follows the same approach as FutureLedger: Google's authorization code flow, handled entirely on our server, with our own session cookie. No third-party auth service is involved.

```text
"Sign in with Google" link → GET /api/auth/login?returnTo=/map
  sets short-lived httpOnly cookies: random state, PKCE verifier, return path
  → 303 to accounts.google.com (scopes: openid email profile)
Google → GET /api/auth/callback?code=…&state=…
  state must equal the cookie (constant-time compare)          → CSRF on the login flow
  code + PKCE verifier exchanged with the client secret          (google-auth-library)
  ID token verified: signature, audience, issuer, expiry; email must be verified
  authService.signInWithGoogle: upsert app_users by Google `sub`
  sets fillindia_session (JWT, HS256, SESSION_SECRET, 30 days) → 303 back to returnTo
```

- **Session:** an httpOnly, `SameSite=Lax`, `Secure` (in production) cookie holding a signed JWT with the user's ID, name, email and picture. No session table is needed. Rotating `SESSION_SECRET` signs everyone out.
- **Identity:** users are keyed by Google's `sub` (stable even if the email changes). Our own UUID is the `user_id` everywhere else.
- **Return path:** `safeReturnTo` only allows paths on this site (no `//host`, absolute URLs or `/api/*`), so the flow can't be used as an open redirect.
- **Errors:** the callback redirects to `/sign-in?error=<code>`. The page shows a fixed message for known codes and never echoes text from the URL.
- **First account:** progress saved before sign-in existed (the old single-owner table or a v1 file) is adopted by the very first account, once, as in FutureLedger.
- **Authorization:** every progress route calls `requireUser()`. The user ID comes only from the verified session, never from the URL or body (unknown body keys are rejected), so no account can read or change another's progress.
- **Browsing is public.** Signed-out visitors can use the catalogue and the map but can't tick trips. Unlike FutureLedger, there's no site-wide login wall, which keeps the heavy map page prerendered and cacheable.

## Sharing

- **Data:** `app_users` gains `handle` (unique, lowercase, validated), `profile_public`, `share_token` (unique, 256-bit base64url), `public_name`, `show_photo` and `show_trips` (`supabase/migrations/20261231000000_sharing.sql`). All sharing is off by default.
- **One public shape:** `sharingService.buildPublicView` (`src/server/services/sharing-service.ts`) is the only place shared data is assembled. `PublicView` has no email, user ID or Google ID, and it applies the photo and trip-list toggles. `/u/[handle]` requires `profile_public`. `/s/[token]` only needs a live token, and rotating the token revokes the old link.
- **Images:** `renderShareImage` (`src/features/sharing/server/share-image.tsx`) uses `ImageResponse` (Satori + Resvg) and embeds a standalone SVG of the map built from the same geometry, with completed zones in their colours. Satori needs `display: flex` on every `div`, and text inside the embedded SVG is not drawn, so the image has no zone labels. Profile photos are fetched only from `lh3.googleusercontent.com` (no SSRF). The Instagram image never prints the private link.
- **Routes:** owner-only `/api/me/*` (session required; a session whose account no longer exists gets 401), public pages streamed inside `<Suspense>`, and `opengraph-image.tsx` for link previews. The header nav sits in `<Suspense>` because these URLs are only known at request time, and the account menu reads the path at click time.

## Data flow

**Catalogue and geometry** are static JSON, imported at module scope and validated with Zod once at load. A malformed file fails `next build`, not a user request.

**Progress** is the only mutable data, and it is per account:

```text
Checkbox / map click (signed in)
  → useTripProgress({ userId }).setCompletion (pending change shown instantly)
  → progress-api.ts (fetch PUT, response validated with Zod)
  → /api/progress/[tripId] (session, Origin, Content-Type, size, body validated)
  → progressService.setTripCompletion(user.id, …) (trip must exist)
  → SupabaseProgressRepository (one idempotent statement, filtered by user_id)
     or JsonFileStore (queued, atomic write) locally
```

Pending changes are held in React state and laid over the server data in the same event. TanStack Query cache updates reach components a task later, which would make a controlled checkbox flicker back. On failure only that trip reverts and a toast explains why. A 401 also refreshes the session. The progress query key includes the user ID, and signing out does a full page load, so cached data never crosses accounts.

## Rendering the map

The map has 407 paths (about 236 KB of geometry). Re-rendering them in React on every click would be wasteful, so:

1. `IndiaMapSvg` is a **Server Component** that outputs the SVG once. Each path has `data-trip-id` and its colour in a `--zone-color` CSS variable.
2. `TripMapCanvas` (client) generates **one CSS rule** listing the completed IDs (`[data-trip-id="KA-02"],… { fill: var(--zone-color) }`). Toggling a trip changes that rule, not the paths. IDs are validated before they reach the stylesheet.
3. Clicks and hover use **event delegation** on the wrapper, so there are no per-path handlers.

The `/map` page is **fully prerendered** (static HTML, CDN-cacheable). The session and progress load in the browser (`GET /api/auth/session`, `GET /api/progress`). Other pages read the session cookie on the server inside `<Suspense>`, and the per-user part streams in after the prerendered shell (Partial Prerendering via `cacheComponents`). `getCurrentUser()` calls `await io()` before checking the token's expiry, because reading the clock after `cookies()` is otherwise a prerender error with Partial Prefetching.

The trip detail mini-map renders only the shapes that intersect the cropped area, so it stays small.

## Persistence and concurrency

`PROGRESS_STORE` picks the implementations once per process (`progress-service.ts`).

**Supabase (deployments)**, in `supabase/migrations/`:

- `app_users(id uuid pk, google_sub unique, email, name, picture, created_at, last_sign_in_at)`.
- `user_trip_completions(user_id → app_users on delete cascade, trip_id, completed_at, pk (user_id, trip_id))`. A row means that user has done that trip. Deleting a user deletes their progress.
- Mark done is `insert … on conflict do nothing`, followed by a lookup when the row already existed, so the first completion time is kept. Clear is a single `delete`. Every query is filtered by `user_id`. Each operation is idempotent and safe across serverless instances.
- User upsert updates by `google_sub` and inserts if missing. A unique violation from two simultaneous first sign-ins falls back to the update.
- Row Level Security is on with no policies, so the public (publishable) key has no access. The server uses the secret key (bypasses RLS) through a `server-only` client with an 8-second timeout. Failures become `ProgressStoreUnavailableError`, and the API answers 503.
- The older single-owner `trip_completions` table is only read once, to hand its rows to the first account. It can be dropped afterwards.

**JSON file (`JsonFileStore`, local development)** holds users and per-user progress in one file (format v2; v1 single-owner files are upgraded on read):

- Every read-modify-write runs through an in-process promise queue, so concurrent requests never lose updates.
- Writes go to a temp file that is renamed over the original, so a crash cannot leave half-written JSON. Renames are retried briefly on Windows `EPERM`/`EBUSY`.
- A corrupt file raises `ProgressStoreCorruptError` and is **never overwritten**.
- Single server with a persistent disk only. Vercel must use Supabase.

## Security

- Sign-in: state + PKCE, server-side code exchange, verified ID token with a verified email, httpOnly signed session, open-redirect-safe return paths, fixed error messages.
- Writes require `Content-Type: application/json`, so a cross-site page cannot send them without a CORS preflight, which is never approved. Requests with a foreign `Origin` are rejected with 403. Logout also checks `Origin`.
- Bodies are limited to 1 KB and validated strictly (unknown keys are rejected). Trip IDs are validated by pattern and must exist.
- Errors return a safe message. Details are logged server-side as structured JSON with a request ID. Logs carry user IDs, never emails or tokens.
- Security headers are set in `next.config.ts`: `nosniff`, `DENY` framing, referrer policy, permissions policy, HSTS.
- A production build refuses to start without `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `SESSION_SECRET` (32+ characters).

## Testing

- Unit and integration tests (Vitest) run route handlers directly against a temp JSON store. They cover the sign-in flow with Google mocked (state, PKCE, unverified email, failures, same account on re-sign-in), session tampering and expiry, safe return paths, 401s, and per-user isolation.
- A live Supabase suite runs when `.env.local` has the Supabase keys. It uses throwaway accounts and deletes them afterwards.
- Playwright runs the production build with the file store. Tests sign in by setting a session cookie signed with the e2e server's own `SESSION_SECRET`, so no test-only login route exists in the app.

## Decisions

| Decision                                                  | Why                                                                                                                                                                               |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Own Google OAuth (google-auth-library + jose)             | Same proven setup as FutureLedger. No extra service. PKCE was added on top.                                                                                                       |
| Public browsing, sign-in to track                         | A travel catalogue is useful signed out, and it keeps `/map` prerendered. Progress is still strictly per account.                                                                 |
| Route handlers + TanStack Query instead of Server Actions | Server Actions re-render the route on each call, which would resend the map payload on every click. A JSON API keeps toggles tiny.                                                |
| No Zustand                                                | The only shared client state is server data (TanStack Query owns it). UI state is local.                                                                                          |
| No shadcn/ui                                              | Only a handful of primitives are needed (Button, Card, Badge, ProgressBar, Skeleton). Native `<input type="checkbox">`, `<select>` and `<details>` are accessible by default.     |
| Map click toggles directly, with Undo                     | Matches the original design (clicking a zone or ticking the checkbox both toggle). Undo covers stray taps on phones.                                                              |
| Supabase via `@supabase/supabase-js`, not raw REST        | The SDK sends both legacy JWT keys and new `sb_secret_` keys correctly (new keys must not be sent as Bearer tokens).                                                              |
| Real 404 via `proxy.ts`                                   | With Cache Components the shell streams with status 200 before `notFound()` runs. The proxy checks the ID first and rewrites unknown ones to a page that is prerendered as a 404. |
