#!/usr/bin/env node
/**
 * Converts the Excel workbooks in `data-source/` into the JSON trip catalogue
 * used by the app (`src/features/trips/data/catalog.json`).
 *
 * The Excel files are the editable source of truth; the generated JSON is the
 * read-only database the app ships with. Re-run after editing the workbooks:
 *
 *   npm run data:import
 *
 * Rows whose Status is "Completed" in the tracker are also merged into the
 * local file progress store (data/progress.json) without overwriting existing
 * entries. With PROGRESS_STORE=supabase they are skipped: tick them in the app.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import readExcelFile from "read-excel-file/node";

const ROOT = process.cwd();
const TRACKER = path.join(ROOT, "data-source", "India_Exploration_Master_Tracker.xlsx");
const COLOURS = path.join(ROOT, "data-source", "India_Trip_Map_Colour_List.xlsx");
const CATALOG_OUT = path.join(ROOT, "src", "features", "trips", "data", "catalog.json");
// Pick up PROGRESS_STORE / PROGRESS_FILE_PATH from .env.local like the app does.
if (existsSync(path.join(ROOT, ".env.local"))) process.loadEnvFile(path.join(ROOT, ".env.local"));
const PROGRESS_FILE = path.resolve(ROOT, process.env.PROGRESS_FILE_PATH ?? "data/progress.json");
const USES_SUPABASE = process.env.PROGRESS_STORE === "supabase";

const TRIP_ID = /^[A-Z]{2,3}-\d{2}$/;
const HEX = /^#[0-9A-F]{6}$/;

/** Cell value as trimmed text. `col` is 1-based, matching the Excel column letters A=1, B=2, ... */
function cellText(row, col) {
  const value = row[col - 1];
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

async function readSheetRows(file, sheetName) {
  const sheets = await readExcelFile(file);
  const sheet = sheets.find((s) => s.sheet === sheetName);
  if (!sheet) throw new Error(`Sheet "${sheetName}" missing in ${path.basename(file)}`);
  return sheet.data;
}

/** Index of the first data row, i.e. the row after the one whose column A is `firstHeader`. */
function firstDataRow(rows, sheetName, firstHeader) {
  const header = rows.findIndex((row, i) => i < 20 && cellText(row, 1) === firstHeader);
  if (header === -1) throw new Error(`Header "${firstHeader}" not found in sheet "${sheetName}"`);
  return header + 1;
}

/** "Delhi (Union Territory / National Capital Territory)" -> { name: "Delhi", isUnionTerritory: true } */
function parseState(raw) {
  const match = raw.match(/^(.*?)\s*\((.*)\)\s*$/);
  if (!match) return { name: raw, isUnionTerritory: false };
  return { name: match[1], isUnionTerritory: /union territory/i.test(match[2]) };
}

/** "Mar–Jun, Sep–Nov; colonial heritage" -> { bestSeason, experience } */
function parseSeason(raw) {
  const i = raw.indexOf(";");
  if (i === -1) return { bestSeason: null, experience: raw };
  return { bestSeason: raw.slice(0, i).trim(), experience: raw.slice(i + 1).trim() };
}

async function readColours() {
  const rows = await readSheetRows(COLOURS, "Trip Colours");
  const colours = new Map();
  for (let r = firstDataRow(rows, "Trip Colours", "Trip ID"); r < rows.length; r++) {
    const row = rows[r];
    const id = cellText(row, 1);
    if (!id) continue;
    colours.set(id, { color: cellText(row, 9).toUpperCase(), colorName: cellText(row, 5) });
  }
  return colours;
}

/** Tracker columns by header text, so inserting or reordering columns in Excel can't shift the data. */
const TRACKER_COLUMNS = {
  id: "Trip ID",
  region: "Region",
  state: "State / UT",
  name: "Trip / Circuit",
  placesCount: "Places Covered",
  duration: "Duration",
  season: "Best Season / Main Experience",
  bestMonths: "Best Months to Go",
  sequence: "Visit Sequence (in order, day by day)",
  status: "Status",
  dateCompleted: "Date Completed",
};

/** Maps each wanted column to its 1-based index, failing clearly if a header is missing. */
function columnIndexes(headerRow, wanted, sheetName) {
  const headers = headerRow.map((cell) => (cell === null || cell === undefined ? "" : String(cell).trim()));
  const indexes = {};
  const missing = [];
  for (const [key, header] of Object.entries(wanted)) {
    const i = headers.indexOf(header);
    if (i === -1) missing.push(`"${header}"`);
    else indexes[key] = i + 1;
  }
  if (missing.length) throw new Error(`Sheet "${sheetName}" is missing column(s): ${missing.join(", ")}`);
  return indexes;
}

const DAY_LINE = /^Day (\d+)( \(optional\))?:\s*(.+)$/;

/**
 * "Day 1: A → B → C\nDay 2 (optional): D" ->
 * [{ day: 1, optional: false, stops: ["A", "B", "C"] }, { day: 2, optional: true, stops: ["D"] }]
 * Returns { error } instead when a line doesn't follow that format.
 */
function parseVisitSequence(text) {
  const days = [];
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (const line of lines) {
    const match = line.match(DAY_LINE);
    if (!match) return { error: `visit sequence line doesn't start with "Day N:": "${line.slice(0, 60)}"` };
    const stops = match[3]
      .split("→")
      .map((stop) => stop.trim())
      .filter(Boolean);
    if (stops.length === 0) return { error: `Day ${match[1]} has no stops` };
    days.push({ day: Number(match[1]), optional: Boolean(match[2]), stops });
  }
  if (days.length === 0) return { error: "visit sequence is empty" };
  if (days.some((d, i) => d.day !== i + 1))
    return { error: "visit sequence days must be numbered 1, 2, 3... in order" };
  return { days };
}

async function readTracker(colours) {
  const rows = await readSheetRows(TRACKER, "All Trips");
  const start = firstDataRow(rows, "All Trips", "Trip ID");
  const col = columnIndexes(rows[start - 1], TRACKER_COLUMNS, "All Trips");

  const trips = [];
  const completed = [];
  const errors = [];

  for (let r = start; r < rows.length; r++) {
    const row = rows[r];
    const cell = (key) => cellText(row, col[key]);
    const id = cell("id");
    if (!id) continue;

    const colour = colours.get(id);
    const state = parseState(cell("state"));
    const season = parseSeason(cell("season"));
    const placesCount = Number(cell("placesCount"));
    const name = cell("name");
    const bestMonths = cell("bestMonths");
    const itinerary = parseVisitSequence(cell("sequence"));
    const at = `Row ${r + 1}: ${id}`;

    if (!TRIP_ID.test(id)) errors.push(`Row ${r + 1}: invalid trip id "${id}"`);
    if (!colour || !HEX.test(colour.color)) errors.push(`${at} has no valid colour`);
    if (!Number.isInteger(placesCount) || placesCount < 1) errors.push(`${at} invalid places count`);
    if (!name) errors.push(`${at} has no name`);
    if (!bestMonths) errors.push(`${at} has no "Best Months to Go"`);
    if (itinerary.error) errors.push(`${at} ${itinerary.error}`);

    trips.push({
      id,
      region: cell("region"),
      state: state.name,
      isUnionTerritory: state.isUnionTerritory,
      name,
      places: name.split(/\s+–\s+/).filter(Boolean),
      placesCount,
      duration: cell("duration"),
      bestSeason: season.bestSeason,
      bestMonths,
      experience: season.experience,
      itinerary: itinerary.days ?? [],
      color: colour?.color ?? "",
      colorName: colour?.colorName ?? "",
    });

    if (cell("status").toLowerCase() === "completed") {
      const date = cell("dateCompleted");
      completed.push({
        id,
        completedAt: date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString() : null,
      });
    }
  }

  const duplicates = trips.map((t) => t.id).filter((id, i, all) => all.indexOf(id) !== i);
  if (duplicates.length) errors.push(`Duplicate trip ids: ${[...new Set(duplicates)].join(", ")}`);
  if (errors.length) throw new Error(`Excel validation failed:\n  ${errors.join("\n  ")}`);

  return { trips, completed };
}

async function writeJsonAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await rename(tmp, file);
}

async function seedProgress(completed) {
  if (completed.length === 0) return 0;
  if (USES_SUPABASE) {
    console.warn(
      `${completed.length} trips are marked Completed in Excel, but progress is stored in Supabase. ` +
        "They were not imported; tick them in the app.",
    );
    return 0;
  }
  let store = { version: 1, updatedAt: new Date().toISOString(), completed: {} };
  try {
    store = JSON.parse(await readFile(PROGRESS_FILE, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  let added = 0;
  for (const { id, completedAt } of completed) {
    if (store.completed[id]) continue;
    store.completed[id] = { completedAt: completedAt ?? new Date().toISOString() };
    added++;
  }
  if (added > 0) {
    store.updatedAt = new Date().toISOString();
    await writeJsonAtomic(PROGRESS_FILE, store);
  }
  return added;
}

const colours = await readColours();
const { trips, completed } = await readTracker(colours);
await writeJsonAtomic(CATALOG_OUT, { generatedFrom: path.basename(TRACKER), trips });
const seeded = await seedProgress(completed);

console.log(`Wrote ${trips.length} trips to ${path.relative(ROOT, CATALOG_OUT)}`);
if (seeded > 0) console.log(`Seeded ${seeded} completed trips into ${path.relative(ROOT, PROGRESS_FILE)}`);
