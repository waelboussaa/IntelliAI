import { describe, expect, it } from "vitest";

import { byLanguage, intlLocale } from "./language.ts";

it("picks the pack the app would: exact, alias, parent, else English", () => {
  const table = { en: "en", fr: "fr", "pt-br": "pt-br", "zh-tw": "zh-tw" };
  expect([" PT-BR ", "pt", "pt-PT", "zh-HK", "zh-Hant-TW", "fr-CA", "xx", undefined, ""].map((language) => byLanguage(table, language)))
    .toEqual(["pt-br", "pt-br", "pt-br", "zh-tw", "zh-tw", "fr", "en", "en", "en"]);
});

it("formats in the language set, and in US English when none or a bad one is set", () => {
  expect([intlLocale("pt-br"), intlLocale(undefined), intlLocale("not a locale!")]).toEqual(["pt-BR", "en-US", "en-US"]);
});


it("returns a present-but-falsy value instead of falling back to English", () => {
  expect(byLanguage({ en: true, fr: false }, "fr")).toBe(false);
  expect(byLanguage({ en: "E", fr: "" }, "fr")).toBe("");
  expect(byLanguage({ en: 1, fr: 0 }, "FR")).toBe(0);
});

describe("byLanguage for Tunisian Derja", () => {
  const table = { en: "en", ar: "ar", fr: "fr", aeb: "aeb" };
  it("prefers Derja's own entry, then Arabic for the Arabic script and French for Arabizi, then English", () => {
    expect(byLanguage(table, "aeb")).toBe("aeb");
    expect(byLanguage({ en: "en", ar: "ar", fr: "fr" }, "aeb")).toBe("ar");
    expect(byLanguage({ en: "en", ar: "ar", fr: "fr" }, "ar-TN")).toBe("ar");
    expect(byLanguage({ en: "en", ar: "ar", fr: "fr" }, "aeb-Arab")).toBe("ar");
    expect(byLanguage({ en: "en", ar: "ar", fr: "fr" }, "aeb-Latn")).toBe("fr");
    expect(byLanguage({ en: "en", ar: "ar", fr: "fr", aeb: "aeb" }, "aeb-latn")).toBe("fr");
    expect(byLanguage({ en: "en", ar: "ar", fr: "fr", "aeb-latn": "arabizi" }, "aeb-Latn")).toBe("arabizi");
    expect(byLanguage({ en: "en" }, "aeb-latn")).toBe("en");
    expect(byLanguage({ en: "en" }, "aeb")).toBe("en");
  });
});

it("never reads Arabic script for Arabizi: aeb-latn goes to French, then English", () => {
  expect(byLanguage({ en: "en", ar: "ar" }, "aeb-latn")).toBe("en");
  expect(byLanguage({ en: "en", ar: "ar", aeb: "aeb" }, "aeb-Latn")).toBe("en");
  expect(byLanguage({ en: "en", ar: "ar", aeb: "aeb" }, "aeb-Latn-TN")).toBe("en");
  expect(byLanguage({ en: "en", ar: "ar", aeb: "aeb", fr: "fr" }, "aeb-latn")).toBe("fr");
  expect(byLanguage({ en: "en", ar: "ar" }, "ar-TN")).toBe("ar");
});
