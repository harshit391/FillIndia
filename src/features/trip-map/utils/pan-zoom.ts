/**
 * Pan/zoom maths for the map. The content is drawn at the viewport's size at
 * scale 1 and transformed with `translate(x, y) scale(scale)` (origin top-left).
 * Pure functions, so they are easy to test without a browser.
 */

export type View = { scale: number; x: number; y: number };
export type Size = { width: number; height: number };
export type Point = { x: number; y: number };

export const MIN_SCALE = 1;
export const MAX_SCALE = 8;
export const IDENTITY: View = { scale: 1, x: 0, y: 0 };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Keeps the scale in range and the map covering the viewport (it can't be dragged off-screen). */
export function clampView(view: View, size: Size): View {
  const scale = clamp(view.scale, MIN_SCALE, MAX_SCALE);
  return {
    scale,
    x: clamp(view.x, size.width * (1 - scale), 0),
    y: clamp(view.y, size.height * (1 - scale), 0),
  };
}

/** Zooms by `factor` keeping `point` (viewport coordinates) fixed under the cursor or fingers. */
export function zoomAt(view: View, factor: number, point: Point, size: Size): View {
  const scale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE);
  const ratio = scale / view.scale;
  return clampView({ scale, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio }, size);
}

export function panBy(view: View, dx: number, dy: number, size: Size): View {
  return clampView({ ...view, x: view.x + dx, y: view.y + dy }, size);
}

/** Centres a box given in unscaled content coordinates, zooming in to at least `minScale`. */
export function focusOn(
  view: View,
  box: { x: number; y: number; width: number; height: number },
  size: Size,
  minScale = 3,
): View {
  // Zoom so the box fills at most ~40% of the viewport, but never zoom out.
  const fit = Math.min((size.width * 0.4) / Math.max(box.width, 1), (size.height * 0.4) / Math.max(box.height, 1));
  const scale = clamp(Math.max(view.scale, Math.min(minScale, fit)), MIN_SCALE, MAX_SCALE);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return clampView({ scale, x: size.width / 2 - cx * scale, y: size.height / 2 - cy * scale }, size);
}

/** Wheel delta to zoom factor. Line/page modes are normalised to pixels; trackpad pinches arrive as small deltas. */
export function wheelZoomFactor(deltaY: number, deltaMode: number): number {
  const pixels = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(-clamp(pixels, -100, 100) * 0.004);
}

export const isIdentity = (view: View) => view.scale === 1 && view.x === 0 && view.y === 0;
