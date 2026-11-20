import { Component, type ErrorInfo, type ReactNode } from "react";

import { copyText } from "@/lib/copy-text";
import { t } from "@/lib/i18n";

/** What "Copy details" puts on the clipboard: the error's message and stack, and React's component stack. Nothing else
 * from the page. */
export function errorDetails(error: Error, componentStack: string | null | undefined): string {
  return [error.message, error.stack ?? "", componentStack ? `Component stack:${componentStack}` : ""].filter(Boolean).join("\n\n");
}

// React unmounts everything below a root that has no error boundary when a render or an effect throws (react.dev,
// "Catching rendering errors with an error boundary"), which left a page showing only the body's background.
export class PageBoundary extends Component<{ children: ReactNode }, { error: Error | null; componentStack: string | null; copied: boolean }> {
  state: { error: Error | null; componentStack: string | null; copied: boolean } = { error: null, componentStack: null, copied: false };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("The page hit an error:", error, info.componentStack);
    this.setState({ componentStack: info.componentStack ?? null });
  }

  render() {
    const { error, componentStack, copied } = this.state;
    if (!error) return this.props.children;
    const copy = () => void copyText(errorDetails(error, componentStack)).then((result) => { if (result === "copied") this.setState({ copied: true }); });
    return (
      <div role="alert" className="flex min-h-screen items-center justify-center p-6 text-center">
        <div className="max-w-md space-y-3">
          <h1 className="text-lg font-semibold">{t("page.broken.title")}</h1>
          <p className="text-sm opacity-75">{t("page.broken.body")}</p>
          <p dir="auto" className="break-words text-xs opacity-60">{error.message}</p>
          <div className="flex justify-center gap-2">
            <button type="button" className="rounded-md border px-3 py-1.5 text-sm" onClick={() => location.reload()}>
              {t("page.broken.reload")}
            </button>
            <button type="button" data-copy-error="" className="rounded-md border px-3 py-1.5 text-sm" onClick={copy}>
              {copied ? t("page.broken.copied") : t("page.broken.copy")}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
