import { describe, expect, it } from "vitest";

import {
  clampView,
  focusOn,
  IDENTITY,
  MAX_SCALE,
  panBy,
  wheelZoomFactor,
  zoomAt,
} from "@/features/trip-map/utils/pan-zoom";

const size = { width: 400, height: 500 };

describe("pan/zoom maths", () => {
  it("keeps the point under the cursor fixed while zooming", () => {
    const point = { x: 100, y: 200 };
    const view = zoomAt(IDENTITY, 2, point, size);
    expect(view.scale).toBe(2);
    // Content point under the cursor before: (100, 200). After: (x + 100*2, y + 200*2) must equal the cursor.
    expect(view.x + 100 * view.scale).toBeCloseTo(point.x);
    expect(view.y + 200 * view.scale).toBeCloseTo(point.y);
  });

  it("never zooms out past the whole map or in past the maximum", () => {
    expect(zoomAt(IDENTITY, 0.5, { x: 0, y: 0 }, size)).toEqual(IDENTITY);
    expect(zoomAt(IDENTITY, 1000, { x: 0, y: 0 }, size).scale).toBe(MAX_SCALE);
  });

  it("does not let the map be dragged off-screen", () => {
    expect(panBy(IDENTITY, 50, 50, size)).toEqual(IDENTITY);
    const zoomed = { scale: 2, x: -100, y: -100 };
    expect(panBy(zoomed, 500, 500, size)).toEqual({ scale: 2, x: 0, y: 0 });
    expect(panBy(zoomed, -5000, -5000, size)).toEqual({ scale: 2, x: -400, y: -500 });
  });

  it("clamps an out-of-range view", () => {
    expect(clampView({ scale: 0.2, x: 30, y: -30 }, size)).toEqual(IDENTITY);
  });

  it("centres and zooms to a box, without zooming out", () => {
    const view = focusOn(IDENTITY, { x: 190, y: 240, width: 20, height: 20 }, size);
    expect(view.scale).toBe(3);
    expect(view.x + 200 * view.scale).toBeCloseTo(200);
    expect(view.y + 250 * view.scale).toBeCloseTo(250);
    expect(focusOn({ scale: 6, x: -1000, y: -1000 }, { x: 190, y: 240, width: 20, height: 20 }, size).scale).toBe(6);
  });

  it("turns wheel deltas into gentle zoom factors", () => {
    expect(wheelZoomFactor(-100, 0)).toBeGreaterThan(1);
    expect(wheelZoomFactor(100, 0)).toBeLessThan(1);
    expect(wheelZoomFactor(-3, 1)).toBeCloseTo(wheelZoomFactor(-48, 0));
    expect(wheelZoomFactor(-100000, 0)).toBeCloseTo(wheelZoomFactor(-100, 0));
  });
});
