import { productName } from "@/lib/brand";
import { en, loadLocalePack, localeChoices, localePacks, locales, packChain, RTL_PACKS, type LocaleKey, type LocalePack, type PackName } from "@/locales";

export function resolveLocale(tag: string | undefined, available: ReadonlySet<string>): string {
  if (!tag) return "en";
  let candidate = tag.toLowerCase();
  while (candidate) {
    if (available.has(candidate)) return candidate;
    const separator = candidate.lastIndexOf("-");
    if (separator < 0) break;
    candidate = candidate.slice(0, separator);
  }
  return "en";
}

const RTL_LANGUAGES = new Set(["ar", "fa", "he", "ur"]);

/** "rtl" or "ltr" for a locale code: an app pack decides by pack (Arabic and Derja in Arabic script are right to left,
 * Derja in Latin script is not); any other tag by its language, unless it names the Latin script. */
export function localeDirection(code: string): "rtl" | "ltr" {
  const tag = code.toLowerCase(), pack = localePacks[tag];
  if (pack) return RTL_PACKS.has(pack) ? "rtl" : "ltr";
  const [language, ...rest] = tag.split("-");
  return RTL_LANGUAGES.has(language!) && !rest.includes("latn") ? "rtl" : "ltr";
}

/** `dir` for a field a person types in: "auto" once it holds text, so it follows what is typed; the page's own direction
 * while it is empty, because "auto" reads an empty field (and its placeholder and caret) as left to right. */
export function fieldDir(value: string | null | undefined): "auto" | "rtl" | "ltr" {
  return value && /\S/.test(value) ? "auto" : localeDirection(active);
}

/** The loaded packs `resolved` shows, in lookup order, ending with English. */
function chainFor(resolved: string): LocalePack[] {
  const name = localePacks[resolved];
  const names = name ? packChain(name) : [resolved, "en"];
  return [...new Set(names.map((shown) => (shown === "en" ? en : locales[shown])).filter((pack): pack is LocalePack => Boolean(pack)))];
}

/** Every tag a pack is shown for, loaded or not. */
export function knownLocales(): Set<string> {
  return new Set([...Object.keys(localePacks), ...Object.keys(locales)]);
}

/** Shows `tag`'s language when its pack is loaded (loadLocale), English otherwise; returns the locale that took effect. */
export function setLocale(tag: string | undefined): string {
  switches += 1;
  return show(resolveLocale(tag, new Set(Object.keys(locales))));
}

/** Loads `tag`'s pack and shows it, unless another language was asked for meanwhile; until then the page keeps the
 * language it shows. Resolves to the locale shown. */
export async function loadLocale(tag: string | undefined): Promise<string> {
  const asked = ++switches;
  await loadLocalePack(resolveLocale(tag, knownLocales())).catch(() => undefined);
  return asked === switches ? show(resolveLocale(tag, new Set(Object.keys(locales)))) : active;
}

function show(resolved: string): string {
  const pack = locales[resolved] ?? en, changed = resolved !== active || pack !== activePack;
  activePack = pack;
  activeChain = chainFor(resolved);
  active = resolved;
  if (changed) {
    shownVersion += 1;
    for (const listener of localeListeners) listener();
  }
  // Screen readers choose pronunciation from <html lang>, and index.html ships "en".
  const root = typeof document === "undefined" ? undefined : document?.documentElement;
  if (root) {
    root.lang = documentLanguage(resolved);
    root.dir = localeDirection(resolved);
  }
  return resolved;
}

export function documentLanguage(code: string): string {
  const pack = localePacks[code];
  const shown = (pack && localeChoices.find((choice) => localePacks[choice.code] === pack)?.code) || code;
  return shown
    .split("-")
    .map((part, index) =>
      index === 0 ? part.toLowerCase()
        : part.length === 2 ? part.toUpperCase()
          : part.length === 4 ? part[0]!.toUpperCase() + part.slice(1).toLowerCase()
            : part.toLowerCase())
    .join("-");
}

/** React cannot see the module variable t() reads, so memoized subtrees take this as a prop. */
export function activeLocale(): string {
  return active;
}

/** The tag dates, times, numbers and lists are written with, for packs whose own tag Intl does not know: Derja in Arabic
 * script as Tunisian Arabic, Derja in Latin script (Arabizi) as Tunisian French, never Arabic. */
const INTL_TAGS: Readonly<Partial<Record<PackName, string>>> = { aeb: "ar-TN", "aeb-latn": "fr-TN" };

/** The Intl tag for an app locale code (activeLocale()): itself, unless its pack writes dates with another (INTL_TAGS). */
export function intlTag(code: string): string {
  const pack = localePacks[code.toLowerCase()];
  return (pack && INTL_TAGS[pack]) || code;
}

export function intlLocale(system: string | undefined = globalThis.navigator?.language): string {
  const pack = localePacks[active], mapped = pack && INTL_TAGS[pack];
  if (mapped) return mapped;
  const tag = documentLanguage(active);
  if (tag.includes("-") || !system) return tag;
  let canonical: string | undefined;
  try {
    canonical = Intl.getCanonicalLocales(system)[0];
  } catch {
    return tag;
  }
  return canonical?.toLowerCase().split("-")[0] === tag ? canonical : tag;
}

const localeListeners = new Set<() => void>();
let shownVersion = 0;

/** Calls `listener` each time the page shows another language (or its pack arrives). useActiveLocale draws memoized
 * components again with it, which a draw of their parent cannot reach. */
export function subscribeLocale(listener: () => void): () => void {
  localeListeners.add(listener);
  return () => localeListeners.delete(listener);
}

/** Grows by one each time the page shows another language or pack. */
export function localeVersion(): number {
  return shownVersion;
}

let active = "en";
let activePack: LocalePack = en;
let activeChain: LocalePack[] = [en];
let switches = 0;

export function tFromServer(key: string | undefined, fallback: string, params?: Record<string, string | number>): string;
export function tFromServer(key: string | undefined, fallback: string | undefined, params?: Record<string, string | number>): string | undefined;
export function tFromServer(key: string | undefined, fallback: string | undefined, params?: Record<string, string | number>): string | undefined {
  if (!key || !Object.hasOwn(en, key)) return fallback;
  const template = lookup(key as LocaleKey);
  const unfilled = [...template.matchAll(/\{(\w+)\}/g)].some(([, name]) => !params || !Object.hasOwn(params, name!));
  return unfilled ? fallback : t(key as LocaleKey, params);
}

export function activePackComplete(): boolean {
  return activePack !== en && Object.keys(en).every((key) => Object.hasOwn(activePack, key));
}

function lookup(key: LocaleKey): string {
  for (const pack of activeChain) {
    const found = pack[key];
    if (found !== undefined) return found;
  }
  return en[key];
}

/** The packs a missing key falls back to before English, as locale codes: [] for most languages. */
export function activeFallbacks(): string[] {
  const name = localePacks[active];
  return name ? packChain(name).slice(1, -1) : [];
}

/** `{app}` is the product's name as a person reads it (productName) unless `params` names it. */
export function t(key: LocaleKey, params?: Record<string, string | number>): string {
  const template = lookup(key);
  if (!params && !template.includes("{app}")) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    params && name in params ? String(params[name]) : name === "app" ? productName() : match,
  );
}
