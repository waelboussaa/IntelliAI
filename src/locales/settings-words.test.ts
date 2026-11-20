import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

import en from "./en.json";
import { resolvedPack } from "../testing/pack-chain";
import { UNTRANSLATED_PACKS, type PackName } from "./index";

/** The redesigned Settings: its nav, page header and pages, the outer menu, and the rows every page shares. A key they
 * render must exist in every language, so a translated window never falls back to English (a German "Sign out"). */
const SETTINGS_DIR = "src/components/settings";
const SHARED = [
  "SettingsPrimitives.tsx", "NotificationSettingsRows.tsx", "AppSettingsRows.tsx", "OpenAtLoginRow.tsx",
  "TalkShortcutRow.tsx", "SidebarProfileMenu.tsx", "PlaceLookCard.tsx", "DefaultBotControls.tsx", "PhoneDevicesSection.tsx",
].map((file) => `src/components/${file}`);

function files(): string[] {
  const own = (readdirSync(SETTINGS_DIR, { recursive: true }) as string[])
    .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts")).map((file) => join(SETTINGS_DIR, file));
  return [...own, ...SHARED];
}

function usedKeys(): string[] {
  const keys = new Set<string>();
  for (const file of files()) {
    const text = readFileSync(file, "utf8");
    // t("key"), labelKey: "key", and the two keys of t(flag ? "one" : "other").
    for (const pattern of [/\bt\(\s*"([A-Za-z0-9_.]+)"/g, /labelKey: "([A-Za-z0-9_.]+)"/g, /\bt\(\s*[^,()"]*\?\s*"([A-Za-z0-9_.]+)"\s*:\s*"([A-Za-z0-9_.]+)"/g]) {
      for (const match of text.matchAll(pattern)) for (const key of match.slice(1)) if (key && Object.hasOwn(en, key)) keys.add(key);
    }
  }
  return [...keys].sort();
}

const LOCALES = (readdirSync("src/locales") as string[]).filter((file) => file.endsWith(".json") && file !== "en.json" && file !== "source-hashes.json")
  .filter((file) => !UNTRANSLATED_PACKS.has(file.slice(0, -".json".length) as PackName));

it("finds the keys Settings renders", () => {
  expect(usedKeys().length).toBeGreaterThan(200);
});

it.each(LOCALES)("%s has every key the Settings window, the outer menu and their shared rows render", (file) => {
  // A partial pack (Derja, Arabizi) may leave a key to its fallback pack: still never English.
  const pack = resolvedPack(file.slice(0, -".json".length));
  expect(usedKeys().filter((key) => !Object.hasOwn(pack, key))).toEqual([]);
});
