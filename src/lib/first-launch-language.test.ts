import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

// QA saw one first launch open in Derja on en-US Windows whose preferred languages were en-US, fr-FR, ar-TN. A first
// launch shows the system's UI language (navigator.language, Electron's app.getLocale()), never a later preference.
const PREFERRED = ["en-US", "fr-FR", "ar-TN"];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("a first launch", () => {
  it("shows the system's UI language, not a later preference, with nothing picked on the desktop or in the page", async () => {
    vi.stubGlobal("navigator", { language: "en-US", languages: PREFERRED });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    const set = vi.fn(async () => true);
    vi.stubGlobal("window", { ogb: { desktopLanguage: { choice: () => null, set, onChange: () => () => {} } } });
    const { loadPageLanguage, startupLocaleTag } = await import("./language-preference");
    expect(startupLocaleTag()).toBe("en-US");
    expect(await loadPageLanguage()).toBe("en");
    expect(set).not.toHaveBeenCalled();
  });

  it("ignores a pick left in the page's storage by another data dir on a first launch, and keeps it on a later one", async () => {
    vi.stubGlobal("navigator", { language: "en-US", languages: PREFERRED });
    vi.stubGlobal("localStorage", { getItem: (key: string) => (key === "omb-language" ? "aeb" : null), setItem: () => {} });
    const set = vi.fn(async () => true);
    const bridge = (fresh: boolean) => ({ ogb: { desktopLanguage: { choice: () => null, set, onChange: () => () => {}, freshStart: () => fresh } } });
    vi.stubGlobal("window", bridge(true));
    const first = await import("./language-preference");
    expect(first.languageChoice()).toBeNull();
    expect(await first.loadPageLanguage()).toBe("en");
    expect(set).not.toHaveBeenCalled();

    vi.resetModules();
    vi.stubGlobal("window", bridge(false));
    const later = await import("./language-preference");
    expect(later.languageChoice()).toBe("aeb");
    expect(set).toHaveBeenCalledWith("aeb");
  });

  it("menus, tray and dialogs follow the system locale too, never ar-TN", () => {
    const { createNativeText } = createRequire(import.meta.url)("../../electron/native-text.cjs") as {
      createNativeText(options: { saved: string | null; system: () => string }): { language(): string };
    };
    expect(createNativeText({ saved: null, system: () => "en-US" }).language()).toBe("en");
    expect(createNativeText({ saved: null, system: () => "fr-FR" }).language()).toBe("fr");
  });
});
