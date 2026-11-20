import en from "./en.json";

export { en };
export type LocaleKey = keyof typeof en;
export type LocalePack = Partial<Record<LocaleKey, string>>;

const packLoaders = {
  de: () => import("./de.json"),
  es: () => import("./es.json"),
  fr: () => import("./fr.json"),
  hi: () => import("./hi.json"),
  ja: () => import("./ja.json"),
  "pt-br": () => import("./pt-br.json"),
  zh: () => import("./zh.json"),
  "zh-tw": () => import("./zh-tw.json"),
  uk: () => import("./uk.json"),
  vi: () => import("./vi.json"),
  tr: () => import("./tr.json"),
  pl: () => import("./pl.json"),
  ru: () => import("./ru.json"),
  it: () => import("./it.json"),
  ko: () => import("./ko.json"),
  ar: () => import("./ar.json"),
  aeb: () => import("./aeb.json"),
  "aeb-latn": () => import("./aeb-latn.json"),
} satisfies Record<string, () => Promise<{ default: LocalePack }>>;

export type PackName = "en" | keyof typeof packLoaders;

/** The packs a key missing from a pack is looked up in, in order, before English. Tunisian Derja in Arabic script falls
 * back to Arabic; Derja in Latin script (Arabizi) to French, which Tunisians read in the same script. Every other pack
 * falls back to English directly. electron/native-text.cjs keeps the same chains (a test checks they match). */
export const packFallbacks: Readonly<Partial<Record<PackName, readonly PackName[]>>> = {
  aeb: ["ar"],
  "aeb-latn": ["fr"],
};

/** The packs `name` shows, in lookup order: itself, its fallbacks, then English. */
export function packChain(name: PackName): PackName[] {
  return [...new Set<PackName>([name, ...(packFallbacks[name] ?? []), "en"])];
}

/** Packs in the language menu whose translation has not landed yet: every key falls back along packChain. The tests that
 * require a key in every pack skip these; a test fails once one of them has keys, so it leaves this list with its first
 * translation. */
export const UNTRANSLATED_PACKS: ReadonlySet<PackName> = new Set<PackName>(["ar", "aeb", "aeb-latn"]);

/** Packs written right to left. Decided by pack, never by the language subtag alone: Derja in Latin script is left to right. */
export const RTL_PACKS: ReadonlySet<PackName> = new Set<PackName>(["ar", "aeb"]);

/** Every language tag the app answers to, and the pack it shows. */
export const localePacks: Readonly<Record<string, PackName>> = {
  en: "en",
  de: "de",
  es: "es",
  fr: "fr",
  hi: "hi",
  ja: "ja",
  pt: "pt-br",
  "pt-br": "pt-br",
  zh: "zh",
  "zh-hant": "zh-tw",
  "zh-hk": "zh-tw",
  "zh-mo": "zh-tw",
  "zh-tw": "zh-tw",
  uk: "uk",
  vi: "vi",
  tr: "tr",
  pl: "pl",
  ru: "ru",
  it: "it",
  ko: "ko",
  ar: "ar",
  "ar-tn": "aeb",
  aeb: "aeb",
  "aeb-arab": "aeb",
  "aeb-latn": "aeb-latn",
};

/** The packs this page has loaded, under every tag that shows them: English, and each one loadLocalePack fetched. */
export const locales: Record<string, LocalePack> = { en };

async function loadPack(name: Exclude<PackName, "en">): Promise<LocalePack> {
  if (locales[name]) return locales[name];
  const pack: LocalePack = (await packLoaders[name]()).default;
  for (const [alias, shown] of Object.entries(localePacks)) if (shown === name) locales[alias] ??= pack;
  locales[name] ??= pack;
  return pack;
}

/** Loads `tag`'s pack and the packs it falls back to. */
export async function loadLocalePack(tag: string): Promise<LocalePack | undefined> {
  const name = localePacks[tag];
  if (!name || name === "en") return locales[tag];
  await Promise.all(packChain(name).filter((shown): shown is Exclude<PackName, "en"> => shown !== "en").map(loadPack));
  return locales[tag];
}

export const localeChoices: ReadonlyArray<{ code: string; label: string }> = [
  { code: "en", label: "English" },
  { code: "de", label: "Deutsch" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
  { code: "hi", label: "हिन्दी" },
  { code: "ja", label: "日本語" },
  { code: "pt-br", label: "Português (Brasil)" },
  { code: "zh", label: "简体中文" },
  { code: "zh-tw", label: "繁體中文（台灣）" },
  { code: "uk", label: "Українська" },
  { code: "vi", label: "Tiếng Việt" },
  { code: "tr", label: "Türkçe" },
  { code: "pl", label: "Polski" },
  { code: "ru", label: "Русский" },
  { code: "it", label: "Italiano" },
  { code: "ko", label: "한국어" },
  { code: "ar", label: "العربية" },
  { code: "aeb", label: "تونسي" },
  { code: "aeb-latn", label: "Tounsi" },
];
