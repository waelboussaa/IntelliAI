
import { useRef } from "react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { useOnScreen } from "@/lib/on-screen";
import { BusyOrb } from "@/components/WorkingIndicator";

export function ImageLoading({ name, className }: { name: string; className: string }) {
  const tile = useRef<HTMLSpanElement>(null);
  const moving = useOnScreen(tile);
  return (
    <span ref={tile} className={cn("flex items-center justify-center", moving && "animate-pulse", className)} role="status">
      <BusyOrb size={17} />
      <span className="sr-only">{t("attach.loadingName", { name })}</span>
    </span>
  );
}
