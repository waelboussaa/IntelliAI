// What a language actually shows for each key: its own pack, then its fallback packs (packChain), never English.
// Partial packs (Derja, Arabizi) rely on their chain, so per-language tests check the resolved words.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { localePacks, packChain, type PackName } from "../locales/index.ts";

const folder = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");
const files = new Map<string, Record<string, string>>();
const file = (name: string): Record<string, string> => {
  let found = files.get(name);
  if (!found) files.set(name, found = JSON.parse(readFileSync(join(folder, `${name}.json`), "utf8")) as Record<string, string>);
  return found;
};

/** The words a language tag (or pack name) shows, merged along its chain without English. */
export function resolvedPack(tag: string): Record<string, string | undefined> {
  const name = (localePacks[tag] ?? tag) as PackName;
  const chain = name === "en" ? ["en"] : packChain(name).filter((pack) => pack !== "en");
  return Object.assign({}, ...chain.slice().reverse().map((pack) => file(pack)));
}
