// Neither importing the server's modules nor starting the server may copy someone's data: a tool or script that imported
// config.ts with a real home once made a copy of ~/.openmausbot in ~/.intelliai, and a stale copy would hide newer data.
// An old install's folder is used in place. Each case runs in its own Node process with a temporary home, never the real one.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

import { DATA_DIR_NAME, LEGACY_DATA_DIR_NAME } from "../electron/data-home.mjs";
import { cliStartsServerOnDefaultFolder, startCliDataHome, startDataHome } from "./data-home-start.ts";
import { removeTempDir } from "./testing/cleanup.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const homes: string[] = [];
afterAll(async () => { for (const home of homes) await removeTempDir(home); });

/** A temporary home holding only a pre-rename data folder. */
function oldInstall(): string {
  const home = mkdtempSync(join(tmpdir(), "intelliai-import-home-"));
  homes.push(home);
  mkdirSync(join(home, LEGACY_DATA_DIR_NAME, "bots"), { recursive: true });
  writeFileSync(join(home, LEGACY_DATA_DIR_NAME, "config.json"), '{"theme":"dark"}');
  return home;
}

/** Imports `modules` in order in a fresh Node process whose home is `home`, then prints config.ts's DATA_DIR. */
function importIn(home: string, modules: string[]): string {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: join(home, "AppData") };
  for (const name of ["OMB_DATA_DIR", "VITEST", "VITEST_POOL_ID", "VITEST_WORKER_ID", "NODE_OPTIONS"]) delete env[name];
  const imports = modules.map((file) => `await import(${JSON.stringify(pathToFileURL(join(ROOT, file)).href)});`).join(" ");
  const script = `${imports} const { DATA_DIR } = await import(${JSON.stringify(pathToFileURL(join(ROOT, "server/config.ts")).href)}); console.log("DATA_DIR=" + DATA_DIR);`;
  const run = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", script], { cwd: ROOT, env, encoding: "utf8", timeout: 120_000 });
  expect(run.status, run.stderr).toBe(0);
  return /DATA_DIR=(.*)/.exec(run.stdout)?.[1]?.trim() ?? "";
}

describe("the pre-rename data folder", () => {
  it("is never copied by importing config.ts: the process reads the old folder and creates nothing", () => {
    const home = oldInstall();
    const before = readdirSync(home).sort();
    expect(importIn(home, [])).toBe(join(home, LEGACY_DATA_DIR_NAME));
    expect(existsSync(join(home, DATA_DIR_NAME))).toBe(false);
    expect(readdirSync(home).sort()).toEqual(before);
  });

  it("is used in place by the server's start, before config.ts binds DATA_DIR", () => {
    const home = oldInstall();
    const before = readdirSync(home).sort();
    expect(importIn(home, ["server/server-data-home.ts"])).toBe(join(home, LEGACY_DATA_DIR_NAME));
    expect(readdirSync(home).sort(), "no ~/.intelliai").toEqual(before);
  });

  it("gives way to ~/.intelliai where that exists, and a new install uses ~/.intelliai", () => {
    const both = oldInstall();
    mkdirSync(join(both, DATA_DIR_NAME));
    expect(importIn(both, ["server/server-data-home.ts"])).toBe(join(both, DATA_DIR_NAME));
    const neither = mkdtempSync(join(tmpdir(), "intelliai-import-home-"));
    homes.push(neither);
    expect(importIn(neither, ["server/server-data-home.ts"])).toBe(join(neither, DATA_DIR_NAME));
    expect(readdirSync(neither)).not.toContain(LEGACY_DATA_DIR_NAME);
  });

  it("is pinned by a CLI command that starts a server, and by no other command", () => {
    for (const argv of [[], ["start"], ["serve", "--port", "1"], ["setup"], ["--no-open"]]) expect(cliStartsServerOnDefaultFolder(argv), argv.join(" ")).toBe(true);
    for (const argv of [["pair"], ["status"], ["--help"], ["--version"], ["doctor"], ["serve", "--data-dir", "/x"], ["start", "--data-dir=/x"], ["config", "get"]]) {
      expect(cliStartsServerOnDefaultFolder(argv), argv.join(" ")).toBe(false);
    }
    const home = oldInstall();
    const env: NodeJS.ProcessEnv = {};
    expect(startCliDataHome(["pair"], env, () => home)).toBeNull();
    expect(env.OMB_DATA_DIR).toBeUndefined();
    expect(startCliDataHome(["serve"], env, () => home)).toBe(join(home, LEGACY_DATA_DIR_NAME));
    expect(env.OMB_DATA_DIR).toBe(join(home, LEGACY_DATA_DIR_NAME));
    expect(existsSync(join(home, DATA_DIR_NAME))).toBe(false);
  });

  it("is left alone when OMB_DATA_DIR already names the folder", () => {
    const home = oldInstall();
    const env: NodeJS.ProcessEnv = { OMB_DATA_DIR: join(home, "custom") };
    expect(startDataHome(env, () => home)).toBe(join(home, "custom"));
    expect(existsSync(join(home, DATA_DIR_NAME))).toBe(false);
  });
});
