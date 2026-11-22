const ALIASES: Record<string, string> = { pt: "pt-br", "zh-hant": "zh-tw", "zh-hk": "zh-tw", "zh-mo": "zh-tw", "ar-tn": "aeb", "aeb-arab": "aeb" };
/** As the app's own packs fall back (src/locales/index.ts): Tunisian Derja in Arabic script reads Arabic, in Latin
 * script (Arabizi) French, then English, never Arabic script. */
const FALLBACKS: Record<string, string> = { aeb: "ar", "aeb-latn": "fr" };

/** The entry for the language set in Settings, else its fallback language ("aeb" → "ar"), else for its parent
 * ("pt-br" → "pt"), else English. */
export function byLanguage<T>(table: { en: T } & Partial<Record<string, T>>, language: string | undefined): T {
  let candidate = language?.trim().toLowerCase() || "en";
  while (candidate) {
    const code = ALIASES[candidate] ?? candidate;
    const entry = table[code] ?? (FALLBACKS[code] ? table[FALLBACKS[code]] : undefined);
    if (entry !== undefined) return entry;
    // Arabizi is Latin script: its parent "aeb" (and so Arabic) is never read for it.
    if (code === "aeb-latn") return table.en;
    const separator = candidate.lastIndexOf("-");
    if (separator < 0) break;
    candidate = candidate.slice(0, separator);
  }
  return table.en;
}

/** The locale dates and times are formatted in: the language set in Settings, else US English. */
export function intlLocale(language: string | undefined): string {
  try {
    return Intl.getCanonicalLocales(language?.trim() || "en-US")[0] ?? "en-US";
  } catch {
    return "en-US";
  }
}
