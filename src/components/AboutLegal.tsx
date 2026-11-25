import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { t } from "@/lib/i18n";

const LEGAL_TEXTS = {
  LICENSE: () => import("../../LICENSE?raw"),
  NOTICE: () => import("../../NOTICE?raw"),
  "INTELLIAI.md": () => import("../../INTELLIAI.md?raw"),
};
export type LegalFile = keyof typeof LEGAL_TEXTS;
export const LEGAL_FILES = Object.keys(LEGAL_TEXTS) as LegalFile[];

/** One of the repository's own license files, word for word, readable offline. */
export function AboutLegal({ file, onBack }: { file: LegalFile; onBack: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const backRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let current = true;
    LEGAL_TEXTS[file]().then((module) => { if (current) setText(module.default); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [file]);
  useEffect(() => backRef.current?.focus(), []);

  return (
    <>
      <div className="flex shrink-0 items-center gap-2">
        <button ref={backRef} type="button" onClick={onBack} aria-label={t("about.legal.back")} title={t("about.legal.back")}
          className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-menu-hover hover:text-ink">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <h2 id="about-dialog-title" className="min-w-0 truncate text-[17px] font-semibold text-ink"><bdi dir="ltr">{file}</bdi></h2>
      </div>
      {failed ? <p role="alert" className="mt-3 text-[13px] text-danger">{t("about.legal.failed", { file })}</p>
        : text === null ? <p role="status" className="mt-3 text-[13px] text-ink-secondary">{t("about.legal.loading")}</p>
        : <pre dir="ltr" tabIndex={0} role="region" aria-labelledby="about-dialog-title" data-about-legal-text=""
            className="mt-3 min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-inset p-3 text-left font-mono text-[12px] leading-[18px] text-ink">{text}</pre>}
    </>
  );
}
