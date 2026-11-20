import { useLayoutEffect, useRef, useState } from "react";
import { Liquid } from "liquid-gooey";
import { useReducedMotion } from "@/components/cloud-buy/live-motion";

interface Place { x: number; y: number; width: number; height: number }

/** Whether a segmented control may draw its choice as a travelling liquid pill; otherwise it paints the chosen button. */
export function useLiquidPill(): boolean {
  return !useReducedMotion() && typeof globalThis.ResizeObserver === "function";
}

function placeOf(track: HTMLElement, index: number): Place | null {
  const button = Array.from(track.children).filter((child): child is HTMLElement => child.tagName === "BUTTON")[index];
  return button ? { x: button.offsetLeft, y: button.offsetTop, width: button.offsetWidth, height: button.offsetHeight } : null;
}

/** The chosen part of a segmented control, placed as the control's first child: a pill under its `index`th button that
 * travels to a new choice and trails as liquid on the way. The control is `relative` and its buttons sit above this layer. */
export function LiquidPill({ index, fill, shadow, opacity }: { index: number; fill: string; shadow?: string; opacity?: number }) {
  const layer = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  useLayoutEffect(() => {
    const track = layer.current?.parentElement;
    if (!track || index < 0) { setPlace(null); return; }
    const measure = () => setPlace(placeOf(track, index));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [index]);
  return (
    <div ref={layer} aria-hidden="true" data-liquid-pill="" className="pointer-events-none absolute inset-0" style={{ opacity }}>
      {place && (
        <Liquid fill={fill} shadow={shadow} className="size-full">
          <Liquid.Item effect="move" move={{ springiness: 0.75, wobble: 0.1, trail: 0.4 }}>
            <div className="rounded-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: place.width, height: place.height, transform: `translate(${place.x}px, ${place.y}px)` }} />
          </Liquid.Item>
        </Liquid>
      )}
    </div>
  );
}
