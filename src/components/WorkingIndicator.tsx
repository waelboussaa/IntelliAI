// The timer writes its own text node once a second instead of committing through React.
import { useEffect, useRef } from "react";
import { ThinkingOrb } from "thinking-orbs";
import { cn } from "@/lib/cn";
import { useSkinTone } from "@/lib/skin-tone";
import { formatElapsed } from "@/lib/working-time";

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
