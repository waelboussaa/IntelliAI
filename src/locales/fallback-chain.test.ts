import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

import { activeFallbacks, activeLocale, documentLanguage, intlLocale, intlTag, loadLocale, localeDirection, setLocale, t } from "@/lib/i18n";
import { formatTime } from "@/lib/clock-time";
import { localizedRelativeTime } from "@/lib/relative-time";
import { dayLabel, localDay } from "@/lib/transcript-derivations";
import { en, localeChoices, localePacks, locales, packChain, UNTRANSLATED_PACKS, type LocalePack } from "./index";

const native = createRequire(import.meta.url)("../../electron/native-text.cjs") as {
  LOCALE_ALIASES: Record<string, string>;
  LOCALE_FALLBACKS: Record<string, readonly string[]>;
  LOCALE_INTL_TAGS: Record<string, string>;
};

const OWN = "settings.language.title", ARABIC = "settings.language.aria", FRENCH = "common.close", ENGLISH_ONLY = "settings.language.subtitleComplete";

afterEach(() => {
  setLocale("en");
  vi.unstubAllGlobals();
});

describe("the three Arabic and Tunisian packs", () => {
  it("are in the language menu under their own names", () => {
    expect(localeChoices.slice(-3)).toEqual([
      { code: "ar", label: "العربية" },
      { code: "aeb", label: "تونسي" },
      { code: "aeb-latn", label: "Tounsi" },
    ]);
  });

  it("answer to their tags: Arabic for any Arabic region but Tunisia, Derja for Tunisia; Arabizi only when asked by name", async () => {
    for (const [tag, shown] of [["ar", "ar"], ["ar-SA", "ar"], ["ar-EG", "ar"], ["ar-TN", "aeb"], ["aeb", "aeb"], ["aeb-Arab", "aeb"], ["aeb-Latn", "aeb-latn"], ["aeb-Latn-TN", "aeb-latn"]]) {
      expect(localePacks[await loadLocale(tag)], tag).toBe(shown);
    }
  });

  it("fall back in a chain: Derja to Arabic, Arabizi to French, every other pack straight to English", () => {
    expect(packChain("aeb")).toEqual(["aeb", "ar", "en"]);
    expect(packChain("aeb-latn")).toEqual(["aeb-latn", "fr", "en"]);
    expect(packChain("ar")).toEqual(["ar", "en"]);
    expect(packChain("de")).toEqual(["de", "en"]);
    expect(packChain("en")).toEqual(["en"]);
  });

  it("the desktop's menus and dialogs use the same chains and the same tags", () => {
    const chains = Object.fromEntries(Object.values(localePacks).filter((name) => packChain(name).length > 2).map((name) => [name, packChain(name).slice(1, -1)]));
    expect(native.LOCALE_FALLBACKS).toEqual(chains);
    for (const [tag, name] of Object.entries(native.LOCALE_ALIASES)) expect(localePacks[tag], tag).toBe(name);
    for (const [code, tag] of Object.entries(native.LOCALE_INTL_TAGS)) expect(intlTag(code), code).toBe(tag);
    expect(Object.keys(native.LOCALE_INTL_TAGS).sort()).toEqual(["aeb", "aeb-latn"]);
  });
});

describe("Arabizi never shows Arabic script", () => {
  const ARABIC_SCRIPT = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

  it("in any string: its chain is its own pack, French, English, with the real packs loaded (Arabic too)", async () => {
    await loadLocale("ar");
    expect(await loadLocale("aeb-latn")).toBe("aeb-latn");
    const arabic = (Object.keys(en) as (keyof typeof en)[]).filter((key) => ARABIC_SCRIPT.test(t(key, {})));
    expect(arabic).toEqual([]);
  });

  it("in dates, times and numbers: Intl writes them as Tunisian French, Derja in Arabic script as Tunisian Arabic", async () => {
    const at = new Date(2026, 10, 21, 21, 56).getTime(), today = localDay(new Date(2026, 10, 25, 12).getTime());
    await loadLocale("aeb-latn");
    expect(intlLocale()).toBe("fr-TN");
    expect(intlTag(activeLocale())).toBe("fr-TN");
    for (const text of [formatTime(at), dayLabel(at, today), localizedRelativeTime(at, activeLocale(), at + 3 * 3_600_000),
      new Intl.NumberFormat(intlLocale()).format(1234.5)]) expect(text).not.toMatch(ARABIC_SCRIPT);
    await loadLocale("aeb");
    expect(intlLocale()).toBe("ar-TN");
    await loadLocale("fr");
    expect(intlTag("fr")).toBe("fr");
  });
});

it("an untranslated pack is still empty: it leaves UNTRANSLATED_PACKS, and every per-pack test covers it, with its first keys", () => {
  for (const name of UNTRANSLATED_PACKS) {
    expect(Object.keys(createRequire(import.meta.url)(`./${name}.json`)), name).toEqual([]);
  }
});

describe("t() along the chain", () => {
  const withPacks = (packs: Record<string, LocalePack>) => {
    const before = Object.keys(packs).map((key) => [key, Object.getOwnPropertyDescriptor(locales, key)] as const);
    for (const [key, pack] of Object.entries(packs)) Object.defineProperty(locales, key, { configurable: true, enumerable: true, writable: true, value: pack });
    return () => {
      for (const [key, descriptor] of before) {
        if (descriptor) Object.defineProperty(locales, key, descriptor);
        else delete locales[key];
      }
    };
  };

  it("shows Derja, then Arabic for a key Derja lacks, then English", () => {
    const restore = withPacks({ aeb: { [OWN]: "اللغة" }, "ar-tn": { [OWN]: "اللغة" }, ar: { [OWN]: "اللغة العربية", [ARABIC]: "اختيار اللغة" } });
    try {
      expect(setLocale("aeb")).toBe("aeb");
      expect(t(OWN)).toBe("اللغة");
      expect(t(ARABIC)).toBe("اختيار اللغة");
      expect(t(ENGLISH_ONLY)).toBe(en[ENGLISH_ONLY]);
      expect(activeFallbacks()).toEqual(["ar"]);
    } finally { restore(); }
  });

  it("shows Arabizi, then French for a key Arabizi lacks, then English, never Arabic", () => {
    const restore = withPacks({ "aeb-latn": { [OWN]: "Lougha" }, fr: { [FRENCH]: "Fermer" }, ar: { [ARABIC]: "اختيار اللغة" } });
    try {
      expect(setLocale("aeb-latn")).toBe("aeb-latn");
      expect(t(OWN)).toBe("Lougha");
      expect(t(FRENCH)).toBe("Fermer");
      expect(t(ARABIC)).toBe(en[ARABIC]);
      expect(activeFallbacks()).toEqual(["fr"]);
    } finally { restore(); }
  });

  it("Arabic itself falls back straight to English", () => {
    const restore = withPacks({ ar: { [OWN]: "اللغة" } });
    try {
      setLocale("ar");
      expect(t(OWN)).toBe("اللغة");
      expect(t(ARABIC)).toBe(en[ARABIC]);
      expect(activeFallbacks()).toEqual([]);
    } finally { restore(); }
  });
});

describe("page language and direction", () => {
  it("is decided by the whole tag: Arabic and Derja in Arabic script right to left, Arabizi left to right", () => {
    expect(localeDirection("ar")).toBe("rtl");
    expect(localeDirection("ar-tn")).toBe("rtl");
    expect(localeDirection("aeb")).toBe("rtl");
    expect(localeDirection("aeb-latn")).toBe("ltr");
    expect(localeDirection("he")).toBe("rtl");
    expect(localeDirection("ar-Latn")).toBe("ltr");
    expect(localeDirection("fr")).toBe("ltr");
  });

  it("sets <html lang> and dir when the language changes", async () => {
    const root = { lang: "en", dir: "" };
    vi.stubGlobal("document", { documentElement: root });
    await loadLocale("ar");
    expect(root).toEqual({ lang: "ar", dir: "rtl" });
    await loadLocale("aeb");
    expect(root).toEqual({ lang: "aeb", dir: "rtl" });
    await loadLocale("aeb-Latn");
    expect(root).toEqual({ lang: "aeb-Latn", dir: "ltr" });
    await loadLocale("de");
    expect(root).toEqual({ lang: "de", dir: "ltr" });
    expect(documentLanguage("ar-tn")).toBe("aeb");
  });
});

describe("the language row's line", async () => {
  const { languageSubtitle } = await import("@/components/AppSettingsRows");
  it("names the fallback language in Simple and Advanced mode, for Derja and Arabizi", () => {
    for (const simple of [true, false]) {
      expect(languageSubtitle({ complete: false, simple, locale: "aeb", fallback: "العربية" })).toBe(t("settings.language.subtitleFallback", { language: "العربية" }));
      expect(languageSubtitle({ complete: false, simple, locale: "aeb-latn", fallback: "Français" })).toContain("Français");
    }
  });

  it("keeps the other languages' lines", () => {
    expect(languageSubtitle({ complete: true, simple: true, locale: "pt-br" })).toBe(t("settings.language.subtitleComplete"));
    expect(languageSubtitle({ complete: false, simple: true, locale: "de" })).toBe(t("settings.simple.language.partial"));
    expect(languageSubtitle({ complete: false, simple: true, locale: "en" })).toBeUndefined();
    expect(languageSubtitle({ complete: false, simple: false, locale: "de" })).toBe(t("settings.language.subtitle"));
  });
});
