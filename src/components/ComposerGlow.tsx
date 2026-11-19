import { useState } from "react";
import { BorderBeam } from "border-beam";
import { VoiceBeam } from "voice-glow";
import { useReducedMotion } from "@/components/cloud-buy/live-motion";
import { cn } from "@/lib/cn";
import { useSkinTone } from "@/lib/skin-tone";

/** Speech arrives through the desktop's speech bridge, which reports words but no loudness, so the glow holds one level. */
const LISTENING_LEVEL = 0.5;

/** border-beam 1.4.1 and voice-glow 0.5.0 call window.matchMedia while rendering without checking that it exists. */
const canGlow = () => typeof globalThis.window?.matchMedia === "function";

/** Mounted while `active`, and on until its fade-out ends, so an idle composer mounts nothing. */
function useShownWhile(active: boolean): [boolean, () => void] {
  const [shown, setShown] = useState(active);
  if (active && !shown) setShown(true);
  return [shown, () => setShown(false)];
}

/** A layer over the composer while something is live: a beam rides its border while a bot works, and a glow rises
 * from its bottom edge while dictation listens. `rounding` is the composer's own radius class. */
export function ComposerGlow({ working, listening, enabled = true, rounding }: {
  working: boolean;
  listening: boolean;
  enabled?: boolean;
  rounding: string;
}) {
  const live = !useReducedMotion() && enabled && canGlow();
  const tone = useSkinTone();
  const [beamShown, beamGone] = useShownWhile(live && working);
  const [voiceShown, voiceGone] = useShownWhile(live && listening);
  if (!beamShown && !voiceShown) return null;
  const surface = <div className={cn("size-full", rounding)} />;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2]">
      {beamShown && (
        <div className="absolute inset-0">
          <BorderBeam size="md" colorVariant="sunset" theme={tone} active={live && working} onDeactivate={beamGone}
            className="h-full">
            {surface}
          </BorderBeam>
        </div>
      )}
      {voiceShown && (
        <div className="absolute inset-0">
          <VoiceBeam colorVariant="sunset" theme={tone} level={LISTENING_LEVEL} active={live && listening} onDeactivate={voiceGone}
            className="h-full">
            {surface}
          </VoiceBeam>
        </div>
      )}
    </div>
  );
}
