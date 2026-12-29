# Architecture

## Layout

```text
data-source/                 Excel workbooks (source of truth for the catalogue)
scripts/                     import-excel.mjs (Excel → JSON)
src/
├── app/                     Routes only: pages compose feature components
│   ├── api/progress/        GET list, GET/PUT one trip
│   ├── api/health/          Liveness + progress store check
│   ├── map/                 Interactive map (fully prerendered)
│   ├── trips/               Catalogue list + [tripId] detail (407 prerendered pages)
│   └── trip-not-found/      Static 404 target for the proxy
├── features/
│   ├── trips/               Catalogue: schema, generated JSON, lookups, search, cards
│   ├── trip-map/            Map geometry, server SVG, client canvas, checklist
│   └── progress/            Progress schemas, stats, API client, query hooks
├── server/
│   ├── repositories/        ProgressRepository + JSON file implementation
│   ├── services/            progress-service (business rules)
│   └── lib/                 API helpers (errors, validation, request IDs), logger
├── shared/                  UI primitives, layout, providers, cn()
├── env.ts                   Validated server environment
└── proxy.ts                 Real 404 for unknown trip IDs
```

Dependency direction: `app → features → server/services → server/repositories → file system`. Client components never import `server/*`. Server-only modules start with `import "server-only"`, so importing one from the browser fails the build.

## Data flow

**Catalogue and geometry** are static JSON, imported at module scope and validated with Zod once at load. A malformed file fails `next build`, not a user request.

**Progress** is the only mutable data:

```text
Checkbox / map click
  → useSetTripCompletion (TanStack Query mutation, optimistic)
  → progress-api.ts (fetch PUT, response validated with Zod)
  → /api/progress/[tripId] (Origin, Content-Type, size, body validated)
  → progressService.setTripCompletion (trip must exist)
  → JsonFileProgressRepository (queued, atomic write)
```

The optimistic update changes only the toggled trip. On failure only that trip is rolled back and a toast explains why. The query refetches after the last of several quick changes settles, so an early response cannot overwrite a later click.

## Rendering the map

The map has 407 paths (about 236 KB of geometry). Re-rendering them in React on every click would be wasteful, so:

1. `IndiaMapSvg` is a **Server Component** that outputs the SVG once. Each path has `data-trip-id` and its colour in a `--zone-color` CSS variable.
2. `TripMapCanvas` (client) generates **one CSS rule** listing the completed IDs (`[data-trip-id="KA-02"],… { fill: var(--zone-color) }`). Toggling a trip changes that rule, not the paths. IDs are validated before they reach the stylesheet.
3. Clicks and hover use **event delegation** on the wrapper, so there are no per-path handlers.

The `/map` page is **fully prerendered** (static HTML, CDN-cacheable). Progress loads in the browser through `GET /api/progress`. Until it arrives, zones stay white and the checkboxes are disabled. Other pages read progress on the server inside `<Suspense>`, which streams it in after the prerendered shell (Partial Prerendering via `cacheComponents`).

The trip detail mini-map renders only the shapes that intersect the cropped area, so it stays small.

## Persistence and concurrency

`JsonFileProgressRepository`:

- Runs every read-modify-write through an in-process promise queue, so concurrent requests never lose updates.
- Writes to a temp file and renames it over the original, so a crash cannot leave half-written JSON. Renames are retried briefly on Windows `EPERM`/`EBUSY`.
- Validates on read. A corrupt file raises `ProgressStoreCorruptError` and is **never overwritten**, so the data can be recovered by hand.

### Moving to a database (multi-user or multi-instance)

`ProgressRepository` is the seam. To add users:

1. Add authentication (for example Auth.js) and resolve the user in the route handlers.
2. Implement `ProgressRepository` with Prisma + PostgreSQL. Use a table `trip_completion(user_id, trip_id, completed_at)` with a unique key on `(user_id, trip_id)` and use `upsert` and `deleteMany` (both are idempotent).
3. Pass the user ID through `progressService` and check authorization on every route.

Neither the components nor the hooks need to change.

## Security

- Writes require `Content-Type: application/json`, so a cross-site page cannot send them without a CORS preflight, which is never approved. Requests with a foreign `Origin` are rejected with 403.
- Bodies are limited to 1 KB and validated strictly (unknown keys are rejected). Trip IDs are validated by pattern and must exist.
- Errors return a safe message. Details are logged server-side as structured JSON with a request ID.
- Security headers are set in `next.config.ts`: `nosniff`, `DENY` framing, referrer policy, permissions policy, HSTS.
- No authentication yet. See the deployment assumptions in the README.

## Decisions

| Decision                                                  | Why                                                                                                                                                                               |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Route handlers + TanStack Query instead of Server Actions | Server Actions re-render the route on each call, which would resend the map payload on every click. A JSON API keeps toggles tiny.                                                |
| No Zustand                                                | The only shared client state is server data (TanStack Query owns it). UI state is local.                                                                                          |
| No shadcn/ui                                              | Only a handful of primitives are needed (Button, Card, Badge, ProgressBar, Skeleton). Native `<input type="checkbox">`, `<select>` and `<details>` are accessible by default.     |
| Map click toggles directly, with Undo                     | Matches the original design (clicking a zone or ticking the checkbox both toggle). Undo covers stray taps on phones.                                                              |
| Real 404 via `proxy.ts`                                   | With Cache Components the shell streams with status 200 before `notFound()` runs. The proxy checks the ID first and rewrites unknown ones to a page that is prerendered as a 404. |
