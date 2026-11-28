import { activeLocale, intlTag, t } from "@/lib/i18n";

/** What Refresh models did to the model list (server/model-manifest/manifest.ts ManifestRefreshOutcome), for engines whose
 * list comes from IntelliAI's release (Claude, Grok, Kimi). Absent for every other engine. */
export interface ModelListOutcome {
  result: "updated" | "unchanged" | "not-published" | "failed" | "disabled" | "skipped";
  source: "bundled" | "download";
  updatedAt: string;
  error?: string;
}

const RESULTS = new Set<ModelListOutcome["result"]>(["updated", "unchanged", "not-published", "failed", "disabled", "skipped"]);

/** The `modelList` of a refresh-models answer, when it is one. */
export function modelListOutcome(value: unknown): ModelListOutcome | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { result, source, updatedAt, error } = value as Record<string, unknown>;
  if (!RESULTS.has(result as ModelListOutcome["result"])) return undefined;
  return {
    result: result as ModelListOutcome["result"],
    source: source === "download" ? "download" : "bundled",
    updatedAt: typeof updatedAt === "string" ? updatedAt : "",
    ...(typeof error === "string" && error ? { error } : {}),
  };
}

function listDate(updatedAt: string): string {
  const at = Date.parse(updatedAt);
  if (Number.isNaN(at)) return updatedAt;
  return new Intl.DateTimeFormat(intlTag(activeLocale()), { dateStyle: "medium" }).format(at);
}

/** One short line for the person who pressed Refresh, and whether it reports a failure. */
export function modelListLine(outcome: ModelListOutcome): { text: string; failed: boolean } {
  const date = listDate(outcome.updatedAt);
  switch (outcome.result) {
    case "updated": return { text: t("model.list.updated"), failed: false };
    case "unchanged": return { text: t("model.list.unchanged"), failed: false };
    case "not-published":
      return { text: t(outcome.source === "bundled" ? "model.list.notPublished" : "model.list.notPublishedDownloaded", { date }), failed: false };
    case "failed": return modelListFailed(outcome.error ?? "");
    case "disabled": return { text: t("model.list.disabled"), failed: false };
    case "skipped": return { text: t("model.list.skipped", { date }), failed: false };
  }
}

/** The refresh itself failed (or the list could not be checked): the reason as the server or the network gave it. */
export function modelListFailed(reason: string): { text: string; failed: true } {
  return { text: t("model.list.failed", { reason: reason.trim() || t("model.list.unknownReason") }), failed: true };
}
