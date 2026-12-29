"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import {
  clampView,
  focusOn,
  IDENTITY,
  panBy,
  wheelZoomFactor,
  zoomAt,
  type Point,
  type Size,
  type View,
} from "@/features/trip-map/utils/pan-zoom";

/** Movement (px) after which a press counts as a drag, not a click. */
const DRAG_THRESHOLD = 6;
const BUTTON_ZOOM = 1.6;
const KEY_PAN = 60;

/**
 * Google-Maps-style pan and zoom for a viewport element:
 * - mouse wheel / trackpad pinch zooms toward the cursor; click-drag pans
 * - two-finger pinch zooms around the fingers; one finger pans once zoomed in
 *   (at 1x one finger scrolls the page, so the map never traps you)
 * - arrow keys pan, + / - zoom, 0 resets
 *
 * A press that turns into a drag swallows the following click, so dragging
 * across a zone never ticks it.
 */
export function usePanZoom() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [view, setViewState] = useState<View>(IDENTITY);
  /** True for button/keyboard/focus changes, which animate; false while a gesture tracks the pointer. */
  const [animate, setAnimate] = useState(false);
  const viewRef = useRef(view);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{ moved: number; lastMid: Point; lastDistance: number } | null>(null);
  const suppressClick = useRef(false);

  const size = (): Size => {
    const el = viewportRef.current;
    return { width: el?.clientWidth ?? 1, height: el?.clientHeight ?? 1 };
  };

  const setView = useCallback((next: View | ((current: View) => View), animated = false) => {
    const value = typeof next === "function" ? next(viewRef.current) : next;
    viewRef.current = value;
    setAnimate(animated);
    setViewState(value);
  }, []);

  const localPoint = (clientX: number, clientY: number): Point => {
    const rect = viewportRef.current!.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  // Wheel needs a non-passive native listener so it can prevent page scrolling.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const point = localPoint(event.clientX, event.clientY);
      setView((current) => zoomAt(current, wheelZoomFactor(event.deltaY, event.deltaMode), point, size()));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setView]);

  // Keep the view valid if the viewport is resized (rotation, window resize).
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setView((current) => clampView(current, size())));
    observer.observe(el);
    return () => observer.disconnect();
  }, [setView]);

  const midpointAndDistance = () => {
    const [a, b] = [...pointers.current.values()];
    if (!a || !b) return null;
    return {
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.hypot(a.x - b.x, a.y - b.y),
    };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointers.current.set(event.pointerId, localPoint(event.clientX, event.clientY));
    const pair = midpointAndDistance();
    gesture.current = {
      moved: gesture.current?.moved ?? 0,
      lastMid: pair?.mid ?? localPoint(event.clientX, event.clientY),
      lastDistance: pair?.distance ?? 0,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return;
    pointers.current.set(event.pointerId, localPoint(event.clientX, event.clientY));

    const pair = midpointAndDistance();
    const current = gesture.current;
    if (pair) {
      // Two fingers: zoom by the change in spread, pan by the change in midpoint.
      const factor = current.lastDistance > 0 ? pair.distance / current.lastDistance : 1;
      setView((v) =>
        panBy(
          zoomAt(v, factor, pair.mid, size()),
          pair.mid.x - current.lastMid.x,
          pair.mid.y - current.lastMid.y,
          size(),
        ),
      );
      current.moved +=
        Math.abs(pair.distance - current.lastDistance) +
        Math.hypot(pair.mid.x - current.lastMid.x, pair.mid.y - current.lastMid.y);
      current.lastMid = pair.mid;
      current.lastDistance = pair.distance;
      return;
    }

    const point = pointers.current.get(event.pointerId)!;
    const dx = point.x - current.lastMid.x;
    const dy = point.y - current.lastMid.y;
    current.lastMid = point;
    current.moved += Math.hypot(dx, dy);
    // One finger at 1x is left to the browser (page scroll); mouse always pans.
    if (event.pointerType === "touch" && viewRef.current.scale === 1) return;
    setView((v) => panBy(v, dx, dy, size()));
  };

  const endPointer = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (!gesture.current) return;
    if (gesture.current.moved > DRAG_THRESHOLD) suppressClick.current = true;
    const remaining = [...pointers.current.values()][0];
    // Lifting one of two fingers continues as a one-finger pan from the remaining finger.
    gesture.current = remaining ? { moved: gesture.current.moved, lastMid: remaining, lastDistance: 0 } : null;
  };

  /** Use as onClickCapture: drops the click that ends a drag. */
  const onClickCapture = (event: { stopPropagation: () => void; preventDefault: () => void }) => {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    event.stopPropagation();
    event.preventDefault();
  };

  const centre = (): Point => ({ x: size().width / 2, y: size().height / 2 });
  const zoomIn = () => setView((v) => zoomAt(v, BUTTON_ZOOM, centre(), size()), true);
  const zoomOut = () => setView((v) => zoomAt(v, 1 / BUTTON_ZOOM, centre(), size()), true);
  const reset = () => setView(IDENTITY, true);

  /** Zooms to an element inside the content (e.g. a trip zone). */
  const focusElement = useCallback(
    (element: Element) => {
      const el = viewportRef.current;
      if (!el) return;
      const v = viewRef.current;
      const viewportRect = el.getBoundingClientRect();
      const rect = element.getBoundingClientRect();
      // Convert from screen space back to unscaled content space.
      const box = {
        x: (rect.left - viewportRect.left - v.x) / v.scale,
        y: (rect.top - viewportRect.top - v.y) / v.scale,
        width: rect.width / v.scale,
        height: rect.height / v.scale,
      };
      setView((current) => focusOn(current, box, size()), true);
    },
    [setView],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const actions: Record<string, () => void> = {
      ArrowLeft: () => setView((v) => panBy(v, KEY_PAN, 0, size()), true),
      ArrowRight: () => setView((v) => panBy(v, -KEY_PAN, 0, size()), true),
      ArrowUp: () => setView((v) => panBy(v, 0, KEY_PAN, size()), true),
      ArrowDown: () => setView((v) => panBy(v, 0, -KEY_PAN, size()), true),
      "+": zoomIn,
      "=": zoomIn,
      "-": zoomOut,
      "0": reset,
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  return {
    viewportRef,
    view,
    animate,
    zoomIn,
    zoomOut,
    reset,
    focusElement,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endPointer,
      onPointerCancel: endPointer,
      onClickCapture,
      onKeyDown,
    },
  };
}
