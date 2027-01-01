import type { Trip } from "@/features/trips/schemas/trip";

/**
 * Filterable facts derived from a trip's free-text fields (month ranges,
 * duration wording, description keywords). Pure functions, so they're easy to
 * test and cheap to precompute once for all 407 trips.
 */

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTH_INDEX = new Map(MONTHS.map((m, i) => [m.toLowerCase(), i + 1]));
// "Oct–Mar", "Oct-Mar" and single months like "Oct" (as in "May–Jun, Oct").
const MONTH_TOKEN =
  /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b(?:\s*[–-]\s*\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b)?/gi;

/**
 * Months (1–12) that the "Best Months to Go" text recommends, including
 * special seasons in brackets such as "(Jul–Sep for waterfalls)". Ranges wrap
 * around the new year: "Oct–Mar" is Oct, Nov, Dec, Jan, Feb, Mar.
 */
export function parseGoodMonths(text: string): Set<number> {
  const months = new Set<number>();
  for (const match of text.matchAll(MONTH_TOKEN)) {
    const from = MONTH_INDEX.get(match[1]!.slice(0, 3).toLowerCase())!;
    const to = match[2] ? MONTH_INDEX.get(match[2].slice(0, 3).toLowerCase())! : from;
    for (let m = from; ; m = (m % 12) + 1) {
      months.add(m);
      if (m === to) break;
    }
  }
  return months;
}

export const LENGTHS = [
  { id: "2", label: "Weekend (2 days)" },
  { id: "2-3", label: "2–3 days" },
  { id: "3", label: "3 days or more" },
] as const;
export type LengthId = (typeof LENGTHS)[number]["id"];

/**
 * Which trip lengths each filter option shows. A flexible 2–3 day trip can be done in 2 days or
 * stretched to 3, so it appears under both "2–3 days" and "3 days or more". "Weekend" stays strict:
 * someone with only two days wants trips that surely fit.
 */
const LENGTH_MATCHES: Record<LengthId, readonly LengthId[]> = {
  "2": ["2"],
  "2-3": ["2", "2-3"],
  "3": ["2-3", "3"],
};

export function lengthMatches(tripLength: LengthId, selected: LengthId): boolean {
  return LENGTH_MATCHES[selected].includes(tripLength);
}

/** "2 days" -> "2", "2–3 days" -> "2-3", "3 days", "3 days minimum, …" -> "3". */
export function lengthOf(duration: string): LengthId {
  if (/2\s*[–-]\s*3/.test(duration)) return "2-3";
  if (/^\s*2\b/.test(duration)) return "2";
  return "3";
}

/** Interests, matched against the trip's name and "main experience" text. */
export const THEMES = [
  {
    id: "heritage",
    label: "Heritage & forts",
    words: [
      "heritage",
      "fort",
      "forts",
      "palace",
      "palaces",
      "mahal",
      "history",
      "historic",
      "architecture",
      "museum",
      "ruins",
      "unesco",
      "colonial",
      "mughal",
      "tomb",
      "tombs",
      "archaeology",
      "archaeological",
      "royal",
      "ancient",
      "haveli",
      "havelis",
      "stepwell",
    ],
  },
  {
    id: "spiritual",
    label: "Temples & spiritual",
    words: [
      "temple",
      "temples",
      "pilgrimage",
      "monastery",
      "monasteries",
      "buddhist",
      "buddha",
      "jain",
      "sikh",
      "sahib",
      "gurudwara",
      "ashram",
      "church",
      "churches",
      "mosque",
      "dargah",
      "shrine",
      "shrines",
      "spiritual",
      "sacred",
      "ghats",
    ],
  },
  {
    id: "nature",
    label: "Hills & nature",
    words: [
      "hill",
      "hills",
      "valley",
      "valleys",
      "lake",
      "lakes",
      "mountain",
      "mountains",
      "landscape",
      "landscapes",
      "scenery",
      "views",
      "forest",
      "forests",
      "garden",
      "gardens",
      "estates",
      "river",
      "himalayan",
      "nature",
      "viewpoints",
      "meadow",
      "meadows",
      "orchards",
      "tea",
      "coffee",
      "snow",
    ],
  },
  {
    id: "waterfalls",
    label: "Waterfalls",
    words: ["falls", "waterfall", "waterfalls"],
  },
  {
    id: "wildlife",
    label: "Wildlife & birds",
    words: [
      "wildlife",
      "tiger",
      "tigers",
      "sanctuary",
      "safari",
      "birding",
      "birds",
      "bird",
      "elephant",
      "elephants",
      "rhino",
      "wetland",
      "wetlands",
      "reserve",
      "mangrove",
      "mangroves",
      "crocodiles",
      "ecology",
    ],
  },
  {
    id: "beaches",
    label: "Beaches & islands",
    words: ["beach", "beaches", "coast", "coastal", "island", "islands", "lagoon", "backwaters", "sea", "seaside"],
  },
  {
    id: "adventure",
    label: "Adventure & remote",
    words: [
      "trek",
      "trekking",
      "remote",
      "altitude",
      "desert",
      "border",
      "rafting",
      "paragliding",
      "caves",
      "cave",
      "offbeat",
      "pass",
      "glacier",
      "camping",
      "adventure",
    ],
  },
  {
    id: "culture",
    label: "Villages & culture",
    words: [
      "culture",
      "cultural",
      "tribal",
      "village",
      "villages",
      "rural",
      "crafts",
      "craft",
      "festival",
      "festivals",
      "market",
      "markets",
      "food",
      "cuisine",
      "handloom",
      "folk",
    ],
  },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

const THEME_WORDS = THEMES.map((theme) => ({ id: theme.id, words: new Set<string>(theme.words) }));

/** Interests a trip matches (possibly several, possibly none). */
export function themesOf(trip: Pick<Trip, "name" | "experience">): ThemeId[] {
  const words = new Set(`${trip.name} ${trip.experience}`.toLowerCase().match(/[a-z]+/g) ?? []);
  return THEME_WORDS.filter((theme) => [...theme.words].some((word) => words.has(word))).map((theme) => theme.id);
}

export type TripFacets = { months: ReadonlySet<number>; length: LengthId; themes: readonly ThemeId[] };

export function facetsOf(trip: Trip): TripFacets {
  return { months: parseGoodMonths(trip.bestMonths), length: lengthOf(trip.duration), themes: themesOf(trip) };
}

/** The current month (1–12) in India, where the trips are. */
export function currentMonthInIndia(now: Date): number {
  return Number(new Intl.DateTimeFormat("en-IN", { month: "numeric", timeZone: "Asia/Kolkata" }).format(now));
}
