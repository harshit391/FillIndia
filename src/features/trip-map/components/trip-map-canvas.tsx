"use client";

import { Minus, Plus, RotateCcw } from "lucide-react";
import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";

import { zoneStateCss } from "@/features/trip-map/utils/zone-state-css";
import { Button } from "@/shared/components/ui/button";

const ZOOM_LEVELS = [1, 1.5, 2, 3, 4] as const;

export type FocusRequest = { tripId: string; nonce: number };

type TripMapCanvasProps = {
  /** The server-rendered `IndiaMapSvg`. */
  children: ReactNode;
  completedIds: ReadonlySet<string>;
  selectedId: string | null;
  onZoneClick: (tripId: string) => void;
  onZoneHover: (tripId: string | null) => void;
  /** When this changes, the map scrolls so that trip's zone is centred. */
  focusRequest: FocusRequest | null;
};

function zoneIdFromEvent(event: MouseEvent | PointerEvent): string | null {
  const target = event.target as Element | null;
  return target?.closest?.("[data-trip-id]")?.getAttribute("data-trip-id") ?? null;
}

/**
 * Makes the static map interactive. Rather than re-rendering 407 paths on each
 * change, it (1) generates one CSS rule that fills the completed zones and
 * (2) uses event delegation for clicks and hover.
 */
export function TripMapCanvas({
  children,
  completedIds,
  selectedId,
  onZoneClick,
  onZoneHover,
  focusRequest,
}: TripMapCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [zoomIndex, setZoomIndex] = useState(0);
  // Scroll centre (as a fraction of the content size) to restore after zooming.
  const pendingCentre = useRef<{ x: number; y: number } | null>(null);
  const zoom = ZOOM_LEVELS[zoomIndex]!;

  function changeZoom(nextIndex: number) {
    const viewport = viewportRef.current;
    if (viewport) {
      pendingCentre.current = {
        x: (viewport.scrollLeft + viewport.clientWidth / 2) / viewport.scrollWidth,
        y: (viewport.scrollTop + viewport.clientHeight / 2) / viewport.scrollHeight,
      };
    }
    setZoomIndex(nextIndex);
  }

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const centre = pendingCentre.current;
    if (!viewport || !centre) return;
    viewport.scrollLeft = centre.x * viewport.scrollWidth - viewport.clientWidth / 2;
    viewport.scrollTop = centre.y * viewport.scrollHeight - viewport.clientHeight / 2;
    pendingCentre.current = null;
  }, [zoom]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !focusRequest) return;
    const zone = viewport.querySelector(`[data-trip-id="${focusRequest.tripId}"]`);
    if (!zone) return;
    const zoneRect = zone.getBoundingClientRect();
    const viewportRect = viewport.getBoundingClientRect();
    viewport.scrollBy({
      left: zoneRect.left + zoneRect.width / 2 - (viewportRect.left + viewportRect.width / 2),
      top: zoneRect.top + zoneRect.height / 2 - (viewportRect.top + viewportRect.height / 2),
      behavior: "smooth",
    });
    viewport.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focusRequest]);

  return (
    <div className="relative">
      <style>{zoneStateCss(completedIds, selectedId)}</style>

      <div
        ref={viewportRef}
        data-map="interactive"
        // The aspect ratio matches the map's viewBox, so at 1× the whole map fits with no scrolling.
        className="aspect-[1436/1600] w-full overflow-auto overscroll-contain rounded-card border border-border bg-map-sea"
        onClick={(event) => {
          const id = zoneIdFromEvent(event);
          if (id) onZoneClick(id);
        }}
        onPointerOver={(event) => onZoneHover(zoneIdFromEvent(event))}
        onPointerLeave={() => onZoneHover(null)}
      >
        <div style={{ width: `${zoom * 100}%` }}>{children}</div>
      </div>

      <div className="absolute top-2 right-2 flex flex-col gap-1 rounded-control bg-surface/90 p-1 shadow-card">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Zoom in"
          disabled={zoomIndex === ZOOM_LEVELS.length - 1}
          onClick={() => changeZoom(zoomIndex + 1)}
        >
          <Plus className="size-5" aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Zoom out"
          disabled={zoomIndex === 0}
          onClick={() => changeZoom(zoomIndex - 1)}
        >
          <Minus className="size-5" aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Reset zoom"
          disabled={zoomIndex === 0}
          onClick={() => changeZoom(0)}
        >
          <RotateCcw className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
