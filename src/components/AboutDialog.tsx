import { useEffect, useRef, useState } from "react";

import { APP_REPOSITORY, RELEASES_URL, REPOSITORY_PUBLIC, appVersion, openExternalLink, platformLabel } from "@/lib/app-links";
import { productName } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useOtherServerName } from "@/lib/other-server";
import { AboutLegal, LEGAL_FILES, type LegalFile } from "./AboutLegal";

/** The app's own version first; `server` (useOtherServerName: set only when the app's window shows another server) adds a
 * line naming it with the version its page runs. A browser, or an app too old to say, keeps the page's version on one line. */
export function aboutVersionLines({ app, bundle, platform, server }: {
  app?: { version: string } | null;
  bundle: string;
  platform: string | null;
  server: string | null;
}): string[] {
  const line = (version: string) => `${t("about.version", { version })}${platform ? ` · ${platform}` : ""}`;
  if (!app?.version) return [line(bundle)];
  return server ? [line(app.version), t("about.connectedTo", { name: server, version: bundle })] : [line(app.version)];
}

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <About onClose={onClose} /> : null;
}

function About({ onClose }: { onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [legal, setLegal] = useState<LegalFile | null>(null);
  const server = useOtherServerName(true);

  useEffect(() => closeRef.current?.focus(), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (legal) leaveLegal(legal);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [legal, onClose]);

  const leaveLegal = (file: LegalFile) => {
    setLegal(null);
    requestAnimationFrame(() => panelRef.current?.querySelector<HTMLButtonElement>(`[data-about-legal-file="${file}"]`)?.focus());
  };
  const [version, connected] = aboutVersionLines({ app: window.ogb?.app, bundle: appVersion(), platform: platformLabel(window.ogb?.platform), server });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-dialog-title"
        className={cn("w-full rounded-2xl border border-hairline/50 bg-panel shadow-2xl",
          legal ? "flex h-[min(640px,100%)] max-w-[640px] flex-col p-4 text-start" : "max-w-[360px] p-6 text-center")}
      >
        {legal ? <AboutLegal file={legal} onBack={() => leaveLegal(legal)} /> : <>
          <img src="/app-icon.svg" alt="" width={56} height={56} className="mx-auto size-14" />
          <h2 id="about-dialog-title" className="mt-3 text-[17px] font-semibold text-ink">
            {productName()}
          </h2>
          <p className="mt-1 text-[13px] text-ink-secondary">{version}</p>
          {connected && <p className="mt-0.5 text-[13px] text-ink-secondary">{connected}</p>}
          <p className="mt-3 text-[13px] leading-relaxed text-ink-secondary">
            {t(REPOSITORY_PUBLIC ? "about.tagline" : "about.taglinePrivate")}
          </p>
          {REPOSITORY_PUBLIC && <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-[13px]">
            <AboutLink label="GitHub" onClick={() => void openExternalLink(APP_REPOSITORY)} />
            <AboutLink label={t("about.releases")} onClick={() => void openExternalLink(RELEASES_URL)} />
          </div>}
          <div data-about-legal="" className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-[13px]">
            {LEGAL_FILES.map((file) => <AboutLink key={file} label={file} data-about-legal-file={file} onClick={() => setLegal(file)} />)}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="mt-5 w-full rounded-xl bg-raised px-4 py-2 text-[13px] font-medium text-ink hover:brightness-110"
          >
            {t("common.close")}
          </button>
        </>}
      </div>
    </div>
  );
}

function AboutLink({ label, ...rest }: { label: string; onClick: () => void; "data-about-legal-file"?: LegalFile }) {
  return <button type="button" className="text-accent hover:underline" {...rest}>{label}</button>;
}
