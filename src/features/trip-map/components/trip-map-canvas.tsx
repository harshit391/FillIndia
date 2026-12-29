"use client";

import { Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useMemo, type MouseEvent, type PointerEvent, type ReactNode } from "react";

import { usePanZoom } from "@/features/trip-map/hooks/use-pan-zoom";
import { isIdentity, MAX_SCALE } from "@/features/trip-map/utils/pan-zoom";
import { zoneStateCss } from "@/features/trip-map/utils/zone-state-css";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/cn";

export type FocusRequest = { tripId: string; nonce: number };

type TripMapCanvasProps = {
  /** The server-rendered `IndiaMapSvg`. */
  children: ReactNode;
  completedIds: ReadonlySet<string>;
  selectedId: string | null;
  onZoneClick: (tripId: string) => void;
  onZoneHover: (tripId: string | null) => void;
  /** When this changes, the map zooms to that trip's zone. */
  focusRequest: FocusRequest | null;
};

function zoneIdFromEvent(event: MouseEvent | PointerEvent): string | null {
  const target = event.target as Element | null;
  return target?.closest?.("[data-trip-id]")?.getAttribute("data-trip-id") ?? null;
}

/**
 * Makes the static map interactive. Rather than re-rendering 407 paths on each
 * change, it (1) generates one CSS rule that fills the completed zones,
 * (2) uses event delegation for clicks and hover, and (3) pans and zooms with
 * a single CSS transform (pinch, wheel, drag, keyboard, buttons).
 */
export function TripMapCanvas({
  children,
  completedIds,
  selectedId,
  onZoneClick,
  onZoneHover,
  focusRequest,
}: TripMapCanvasProps) {
  const { viewportRef, view, animate, zoomIn, zoomOut, reset, focusElement, handlers } = usePanZoom();
  const css = useMemo(() => zoneStateCss(completedIds, selectedId), [completedIds, selectedId]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !focusRequest) return;
    const zone = viewport.querySelector(`[data-trip-id="${focusRequest.tripId}"]`);
    if (!zone) return;
    focusElement(zone);
    viewport.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focusRequest, focusElement, viewportRef]);

  const zoomed = view.scale > 1;

  return (
    <div
      className="relative mx-auto w-full"
      // Fit the whole map on screen: at most the viewport height minus the
      // header and controls, keeping the map's own 1436:1600 aspect ratio.
      style={{ maxWidth: "calc((100dvh - 9rem) * 1436 / 1600)" }}
    >
      <style>{css}</style>

      <div
        ref={viewportRef}
        data-map="interactive"
        role="region"
        aria-label="Trip map. Drag to move, scroll or pinch to zoom. With the keyboard: arrow keys move, plus and minus zoom, 0 resets."
        tabIndex={0}
        className={cn(
          "relative aspect-[1436/1600] w-full overflow-hidden rounded-card border border-border bg-map-sea select-none",
          zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-default",
        )}
        // At 1x a single finger scrolls the page; once zoomed, every touch belongs to the map.
        style={{ touchAction: zoomed ? "none" : "pan-y" }}
        onClick={(event) => {
          const id = zoneIdFromEvent(event);
          if (id) onZoneClick(id);
        }}
        onPointerOver={(event) => onZoneHover(zoneIdFromEvent(event))}
        onPointerLeave={(event) => {
          onZoneHover(null);
          if (event.pointerType === "mouse") handlers.onPointerCancel(event);
        }}
        onPointerDown={handlers.onPointerDown}
        onPointerMove={handlers.onPointerMove}
        onPointerUp={handlers.onPointerUp}
        onPointerCancel={handlers.onPointerCancel}
        onClickCapture={handlers.onClickCapture}
        onKeyDown={handlers.onKeyDown}
        onDragStart={(event) => event.preventDefault()}
      >
        <div
          className={cn("origin-top-left", animate && "transition-transform duration-200 ease-out")}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        >
          {children}
        </div>
      </div>

      <div className="absolute top-2 right-2 flex flex-col gap-1 rounded-control bg-surface/90 p-1 shadow-card">
        <Button variant="ghost" size="icon" aria-label="Zoom in" disabled={view.scale >= MAX_SCALE} onClick={zoomIn}>
          <Plus className="size-5" aria-hidden />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Zoom out" disabled={!zoomed} onClick={zoomOut}>
          <Minus className="size-5" aria-hidden />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Reset zoom" disabled={isIdentity(view)} onClick={reset}>
          <RotateCcw className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
