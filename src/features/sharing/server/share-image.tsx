import "server-only";

import { ImageResponse } from "next/og";

import { computeProgressStats, formatRatio } from "@/features/progress/utils/progress-stats";
import { SHARE_IMAGE_SIZES, type PublicView, type ShareImageFormat } from "@/features/sharing/schemas/sharing";
import { getMapGeometry } from "@/features/trip-map/services/map-geometry";
import { getAllTrips, getTripById } from "@/features/trips/services/catalog";

/** Image palette (CSS variables don't exist inside generated images); mirrors globals.css. */
const COLORS = {
  background: "#f8fafc",
  foreground: "#0f172a",
  muted: "#475569",
  primary: "#0f766e",
  primarySoft: "#ccfbf1",
  accent: "#c2410c",
  sea: "#d6e5f2",
  zone: "#ffffff",
  zoneStroke: "#555555",
  noTrip: "#cdcdcd",
  border: "#000000",
} as const;

const escapeAttr = (value: string) => value.replace(/[&"<>]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/**
 * The trip map as a standalone SVG document, with completed zones filled in
 * their own colours. Labels are left out: they are unreadable at image size,
 * and text inside an embedded SVG is not rendered.
 */
export function buildMapSvg(completedIds: ReadonlySet<string>): string {
  const map = getMapGeometry();
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${map.viewBox}">`,
    `<rect width="100%" height="100%" fill="${COLORS.sea}"/>`,
    ...map.insets.map(
      (box) =>
        `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="none" stroke="${COLORS.zoneStroke}" stroke-width="0.8"/>`,
    ),
    ...map.noTripAreas.map((d) => `<path d="${escapeAttr(d)}" fill="${COLORS.noTrip}"/>`),
    ...map.trips.map((zone) => {
      const fill = completedIds.has(zone.id) ? (getTripById(zone.id)?.color ?? zone.color) : COLORS.zone;
      return `<path d="${escapeAttr(zone.d)}" fill="${fill}" stroke="${COLORS.zoneStroke}" stroke-width="0.4"/>`;
    }),
    ...map.stateOutlines.map(
      (d) => `<path d="${escapeAttr(d)}" fill="none" stroke="${COLORS.border}" stroke-width="1.1"/>`,
    ),
    "</svg>",
  ];
  return parts.join("");
}

const PHOTO_HOSTS = new Set(["lh3.googleusercontent.com"]);

/** Fetches a Google profile photo as a data URI. Only Google's photo host is allowed (no SSRF); failures are skipped. */
async function photoDataUri(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !PHOTO_HOSTS.has(parsed.hostname)) return null;
    const response = await fetch(parsed, { signal: AbortSignal.timeout(3000) });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !type.startsWith("image/")) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength > 512 * 1024) return null;
    return `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

type Layout = {
  padding: number;
  title: number;
  big: number;
  body: number;
  mapHeight: number;
  regions: number;
};

const LAYOUTS: Record<ShareImageFormat | "og", Layout> = {
  story: { padding: 72, title: 44, big: 120, body: 34, mapHeight: 1060, regions: 4 },
  post: { padding: 64, title: 38, big: 96, body: 30, mapHeight: 760, regions: 0 },
  square: { padding: 56, title: 34, big: 80, body: 28, mapHeight: 600, regions: 0 },
  og: { padding: 48, title: 32, big: 72, body: 26, mapHeight: 534, regions: 3 },
};

export const OG_SIZE = { width: 1200, height: 630 };

/**
 * Renders a shareable PNG of someone's map: Instagram Story/Post/Square, or a
 * 1200×630 link preview ("og"). `shareUrl` is printed as the footer.
 */
export async function renderShareImage(
  view: PublicView,
  format: ShareImageFormat | "og",
  shareUrl: string,
  headers: Record<string, string> = {},
): Promise<ImageResponse> {
  const size = format === "og" ? OG_SIZE : SHARE_IMAGE_SIZES[format];
  const layout = LAYOUTS[format];
  const completed = new Set(view.completedTripIds);
  const stats = computeProgressStats(getAllTrips(), completed);
  const mapSrc = `data:image/svg+xml;base64,${Buffer.from(buildMapSvg(completed)).toString("base64")}`;
  const photo = await photoDataUri(view.picture);
  const mapWidth = Math.round((layout.mapHeight * 1436) / 1600);
  const topRegions = [...stats.byRegion].sort((a, b) => b.ratio - a.ratio).slice(0, layout.regions);
  const isOg = format === "og";

  const header = (
    <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- rendered into a PNG, not a page
        <img src={photo} width={layout.title * 2} height={layout.title * 2} style={{ borderRadius: 9999 }} alt="" />
      ) : null}
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: layout.title, fontWeight: 700, color: COLORS.foreground }}>
          {view.displayName}
        </div>
        <div style={{ display: "flex", fontSize: layout.body, color: COLORS.primary }}>
          is colouring in India on FillIndia
        </div>
      </div>
    </div>
  );

  const numbers = (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
        <div
          style={{ display: "flex", fontSize: layout.big, fontWeight: 700, color: COLORS.foreground, lineHeight: 1 }}
        >
          {stats.completed}
        </div>
        <div
          style={{ display: "flex", fontSize: layout.body * 1.3, color: COLORS.muted }}
        >{`of ${stats.total} trips`}</div>
      </div>
      <div style={{ display: "flex", fontSize: layout.body, color: COLORS.accent, marginTop: 8 }}>
        {`${formatRatio(stats.ratio)} of India explored`}
      </div>
      {topRegions.map((region) => (
        <div
          key={region.name}
          style={{ display: "flex", flexDirection: "column", marginTop: 18, width: isOg ? 420 : "100%" }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: layout.body * 0.8,
              color: COLORS.muted,
            }}
          >
            <span>{region.name}</span>
            <span>{`${region.completed}/${region.total}`}</span>
          </div>
          <div
            style={{ display: "flex", height: 12, borderRadius: 9999, background: COLORS.primarySoft, marginTop: 6 }}
          >
            <div
              style={{
                width: `${Math.max(region.ratio * 100, region.completed > 0 ? 2 : 0)}%`,
                height: 12,
                borderRadius: 9999,
                background: COLORS.primary,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );

  const map = (
    // eslint-disable-next-line @next/next/no-img-element -- rendered into a PNG, not a page
    <img src={mapSrc} width={mapWidth} height={layout.mapHeight} style={{ borderRadius: 24 }} alt="" />
  );

  const footer = (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: layout.body * 0.8, color: COLORS.muted }}>
      <span style={{ fontWeight: 700, color: COLORS.primary }}>FillIndia</span>
      <span>{shareUrl.replace(/^https?:\/\//, "")}</span>
    </div>
  );

  const body = isOg ? (
    <div style={{ display: "flex", flex: 1, gap: 40, alignItems: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 32 }}>
        {header}
        {numbers}
      </div>
      {map}
    </div>
  ) : (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 36 }}>
      {header}
      {numbers}
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center" }}>{map}</div>
    </div>
  );

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        padding: layout.padding,
        gap: 24,
        background: COLORS.background,
      }}
    >
      {body}
      {footer}
    </div>,
    { ...size, headers },
  );
}
