import { expect, it } from "vitest";

import { resolvedPack } from "../testing/pack-chain";
import { locales } from "./index";

it("words the unreadable-credential-store notice for any device, never calling it a Mac", () => {
  const packs = Object.entries(locales) as Array<[string, Record<string, string | undefined>]>;
  expect(packs.length).toBeGreaterThan(10);
  for (const [language] of packs) {
    const pack = resolvedPack(language);
    expect(pack["connectors.stale"], language).toBeTruthy();
    expect(pack["connectors.stale"], language).not.toMatch(/Mac/);
  }
});
