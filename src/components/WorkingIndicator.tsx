// The timer writes its own text node once a second instead of committing through React.
import { useEffect, useRef } from "react";
import { ThinkingOrb, type OrbState } from "thinking-orbs";
import { useReducedMotion } from "@/components/cloud-buy/live-motion";
import { cn } from "@/lib/cn";
import { useSkinTone } from "@/lib/skin-tone";
import { formatElapsed } from "@/lib/working-time";

/** Something is on its way: thinking-orbs' inline design (its 64px one from 32px up), drawn at `size` or at the size its
 * `className` gives; hidden from screen readers unless it has a `label`. It stills itself under the app's or the system's reduced motion, and off screen. */
export function BusyOrb({ size, state = "working", label, className }: { size?: number; state?: OrbState; label?: string; className?: string }) {
  const tone = useSkinTone();
  const still = useReducedMotion();
  return (
    <span data-busy-orb="" {...label ? { role: "img", "aria-label": label } : { "aria-hidden": true }} className={cn("inline-flex size-4 shrink-0 items-center justify-center", className)}
      style={size ? { width: size, height: size } : undefined}>
      <ThinkingOrb state={state} size={size && size >= 32 ? 64 : 20} theme={tone} paused={still} style={{ width: "100%", height: "100%" }} />
    </span>
  );
}

/** A bot at work: thinking-orbs' 20px design, drawn at `size`. It stills itself under reduced motion and off screen. */
export function WorkingOrb({ size = 16, className }: { size?: number; className?: string }) {
  const tone = useSkinTone();
  return (
    <span data-working-orb="" className={cn("flex shrink-0 items-center", className)} aria-hidden="true">
      <ThinkingOrb state="working" size={20} theme={tone} style={{ width: size, height: size }} />
    </span>
  );
}

export function WorkingTimer({ since, className }: { since: number; className?: string }) {
  const node = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const tick = () => {
      if (node.current) node.current.textContent = formatElapsed(Date.now() - since);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [since]);
  return <span ref={node} className={cn("tabular-nums", className)} />;
}
