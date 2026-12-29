# FillIndia

A travel tracker for exploring India one short trip at a time. The catalogue has **407 two- and three-day trips** across all 28 states and 8 union territories. Each trip is a zone on an SVG map of India: tick a trip as done and its zone fills with that trip's colour.

- **Overview** (`/`): overall progress and progress by region.
- **Trip map** (`/map`): the interactive map next to a checklist grouped by state, with search and a To do / Done filter. Clicking a zone toggles it (with Undo), and hovering shows the trip name. Zoom buttons help with small states.
- **All trips** (`/trips`): filter by region, status, or a search term (for example "tea" or "forts"). Filters are kept in the URL.
- **Trip detail** (`/trips/KA-02`): duration, best season, stops, a cropped map of the state with the trip highlighted, and a completion toggle.

## Quick start

Requires Node.js 24 or later.

```bash
npm install
npm run dev          # http://localhost:3000
```

Progress is saved to `data/progress.json` (created on first use, git-ignored).

## Data: Excel is the source, JSON is the database

| File                                                | Role                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------ |
| `data-source/India_Exploration_Master_Tracker.xlsx` | Trip catalogue: region, state, circuit, places, duration, season         |
| `data-source/India_Trip_Map_Colour_List.xlsx`       | Each trip's map colour                                                   |
| `src/features/trips/data/catalog.json`              | **Generated** from the two workbooks. Do not edit by hand                |
| `src/features/trip-map/data/india-map.json`         | Map geometry: trip outlines, state borders, label positions, inset boxes |
| `data/progress.json`                                | Completed trips (runtime data, written by the app)                       |

After editing the workbooks, regenerate the catalogue:

```bash
npm run data:import
```

The import validates every row (ID format, colour, places count, duplicates) and fails with row numbers if something is wrong. Rows whose **Status** is `Completed` in the tracker are also merged into `data/progress.json`. Existing progress is never overwritten.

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

## Environment

All variables are optional and server-only. See `.env.example`.

| Variable             | Default              | Purpose                            |
| -------------------- | -------------------- | ---------------------------------- |
| `PROGRESS_FILE_PATH` | `data/progress.json` | Where progress is stored           |
| `LOG_LEVEL`          | `info`               | `debug`, `info`, `warn` or `error` |

## Running in production

```bash
npm run build
npm run start        # http://localhost:3000
```

`/api/health` reports whether the server is up and the progress store is readable.

**Important assumptions:**

- **Single user, no login.** Anyone who can reach the site can change progress. Run it privately (locally, on a home server, or behind your host's access control) until authentication is added.
- **Single instance.** The JSON file store serialises writes within one process. Do not run several replicas against the same file. See [ARCHITECTURE.md](ARCHITECTURE.md) for moving to a database.
- Serverless hosts with read-only or ephemeral file systems (for example Vercel) cannot persist `data/progress.json`. Run it on a machine or VM with a persistent disk, or switch to a database first.

## API

| Method | Path                    | Body                    | Result                                                |
| ------ | ----------------------- | ----------------------- | ----------------------------------------------------- |
| `GET`  | `/api/progress`         |                         | `{ data: { completedTripIds, updatedAt } }`           |
| `GET`  | `/api/progress/:tripId` |                         | `{ data: { tripId, completed, completedAt } }`        |
| `PUT`  | `/api/progress/:tripId` | `{ "completed": true }` | `{ data: { tripId, completed, completedAt } }`        |
| `GET`  | `/api/health`           |                         | `{ status, checks }` (503 if the store is unreadable) |

Errors use the same shape, `{ error: { code, message } }`, with 400, 403, 404, 413, 415 or 500. `PUT` is idempotent. Marking a trip done twice keeps the first completion time.
