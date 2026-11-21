// Security: the IntelliAI build ships no usage analytics. No module may load PostHog, and no code may name its hosts,
// except the local-only block list (which exists to refuse them) and the connected-apps catalog, where PostHog is a
// third-party app a person may connect to their own account through Composio.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const SOURCE_DIRS = ["src", "electron", "server", "shared", "packages", "companion", "scripts", "connector", "relay", "cloudflare"];
const SKIP_DIRS = new Set(["node_modules", "dist", "dist-server", "dist-companion", "locales", ".turbo", "build"]);
const CODE = /\.(?:[cm]?[jt]sx?)$/;
const THIS_FILE = "shared/no-analytics.test.ts";
const MAY_NAME_POSTHOG_HOST = new Set([
  "shared/edition.ts",
  "electron/edition.mjs",
  "server/composio.ts",
]);

function codeFiles(dir: string): string[] {
  let entries;
  try { entries = readdirSync(join(ROOT, dir), { withFileTypes: true }); } catch { return []; }
  return entries.flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : codeFiles(path);
    return CODE.test(entry.name) ? [path] : [];
  });
}

const files = SOURCE_DIRS.flatMap(codeFiles).filter((file) => file !== THIS_FILE);
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("no usage analytics", () => {
  it("has source to scan", () => {
    expect(files.length).toBeGreaterThan(1000);
    expect(files).toContain("src/App.tsx");
    expect(files).toContain("electron/main.mjs");
  });

  it("no module imports or requires PostHog", () => {
    const loads = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'](?:posthog-js|posthog-node|@posthog\/[^"']*)["']/;
    expect(files.filter((file) => loads.test(read(file))).map((file) => relative(ROOT, join(ROOT, file)).split(sep).join("/"))).toEqual([]);
  });

  it("no shipped code names a PostHog host outside the block list and the connected-apps catalog", () => {
    // Tests may name it: they prove the block list refuses it.
    const shipped = files.filter((file) => !/\.(?:node-)?test\.[cm]?[jt]sx?$/.test(file));
    expect(shipped.filter((file) => !MAY_NAME_POSTHOG_HOST.has(file) && /posthog\.com/i.test(read(file)))).toEqual([]);
  });

  it("no PostHog package is a dependency", () => {
    const manifests = ["package.json", ...readdirSync(join(ROOT, "packages")).map((name) => `packages/${name}/package.json`)];
    for (const manifest of manifests) {
      let text: string;
      try { text = read(manifest); } catch { continue; }
      const json = JSON.parse(text) as Record<string, Record<string, string> | undefined>;
      const names = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"].flatMap((field) => Object.keys(json[field] ?? {}));
      expect(names.filter((name) => /posthog/i.test(name)), manifest).toEqual([]);
    }
  });
});
