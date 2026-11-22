import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";

import { DATA_DIR_NAME, defaultDataDir, isDataDirName, LEGACY_DATA_DIR_NAME, migrateLegacyDataDir } from "./data-home.mjs";

const homes = [];
afterEach(() => { for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true }); });
const tempHome = () => { const home = mkdtempSync(path.join(tmpdir(), "intelliai-data-home-")); homes.push(home); return home; };
const quiet = { log: () => {} };

/** Every file under `dir`, as relative path → contents. */
function tree(dir, base = dir) {
  const out = {};
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) Object.assign(out, tree(full, base));
    else out[path.relative(base, full)] = readFileSync(full, "utf8");
  }
  return out;
}

test("the data folder is ~/.intelliai", () => {
  const home = tempHome();
  assert.equal(DATA_DIR_NAME, ".intelliai");
  assert.equal(defaultDataDir(home, quiet), path.join(home, ".intelliai"));
  assert.equal(existsSync(path.join(home, ".intelliai")), false, "nothing to copy: the folder is made by whoever writes first");
  assert.ok(isDataDirName(".intelliai") && isDataDirName(LEGACY_DATA_DIR_NAME) && !isDataDirName(".claude"));
});

test("copies the legacy folder once, whole, and never changes or deletes it", () => {
  const home = tempHome();
  const legacy = path.join(home, LEGACY_DATA_DIR_NAME);
  mkdirSync(path.join(legacy, "workspaces", "bot-1"), { recursive: true });
  writeFileSync(path.join(legacy, "config.json"), '{"language":"fr"}');
  writeFileSync(path.join(legacy, "workspaces", "bot-1", "notes.md"), "keep me");
  writeFileSync(path.join(legacy, "openmausbot-server.lease"), "pid 123");
  const before = tree(legacy);

  assert.equal(migrateLegacyDataDir(home, quiet), true);
  const copied = tree(path.join(home, ".intelliai"));
  assert.deepEqual(copied, { "config.json": '{"language":"fr"}', [path.join("workspaces", "bot-1", "notes.md")]: "keep me" }, "a running server's lease is not copied");
  assert.deepEqual(tree(legacy), before, "the old folder is exactly as it was");
  assert.deepEqual(readdirSync(home).sort(), [".intelliai", LEGACY_DATA_DIR_NAME].sort(), "no staging folder is left behind");

  writeFileSync(path.join(legacy, "config.json"), '{"language":"de"}');
  assert.equal(migrateLegacyDataDir(home, quiet), false, "once ~/.intelliai exists it is never copied over again");
  assert.equal(readFileSync(path.join(home, ".intelliai", "config.json"), "utf8"), '{"language":"fr"}');
});

test("leaves an existing ~/.intelliai alone, and does nothing without a legacy folder", () => {
  const home = tempHome();
  mkdirSync(path.join(home, ".intelliai"));
  writeFileSync(path.join(home, ".intelliai", "config.json"), "new");
  mkdirSync(path.join(home, LEGACY_DATA_DIR_NAME));
  writeFileSync(path.join(home, LEGACY_DATA_DIR_NAME, "config.json"), "old");
  assert.equal(migrateLegacyDataDir(home, quiet), false);
  assert.equal(readFileSync(path.join(home, ".intelliai", "config.json"), "utf8"), "new");
  const empty = tempHome();
  assert.equal(migrateLegacyDataDir(empty, quiet), false);
  assert.deepEqual(readdirSync(empty), []);
});

test("a legacy file that is not a folder is never copied", () => {
  const home = tempHome();
  writeFileSync(path.join(home, LEGACY_DATA_DIR_NAME), "not a folder");
  assert.equal(migrateLegacyDataDir(home, quiet), false);
  assert.equal(existsSync(path.join(home, ".intelliai")), false);
});

test("copies the folders named after the legacy one too (a clean workspace, profiles, a local workspace), each left as it was", () => {
  const home = tempHome();
  for (const name of [LEGACY_DATA_DIR_NAME, `${LEGACY_DATA_DIR_NAME}-clean`, `${LEGACY_DATA_DIR_NAME}-profiles`, `${LEGACY_DATA_DIR_NAME}-w-abc`]) {
    mkdirSync(path.join(home, name));
    writeFileSync(path.join(home, name, "marker.txt"), name);
  }
  writeFileSync(path.join(home, `${LEGACY_DATA_DIR_NAME}-not-a-folder`), "file");
  assert.equal(migrateLegacyDataDir(home, quiet), true);
  for (const suffix of ["", "-clean", "-profiles", "-w-abc"]) {
    assert.equal(readFileSync(path.join(home, `.intelliai${suffix}`, "marker.txt"), "utf8"), `${LEGACY_DATA_DIR_NAME}${suffix}`);
    assert.equal(readFileSync(path.join(home, `${LEGACY_DATA_DIR_NAME}${suffix}`, "marker.txt"), "utf8"), `${LEGACY_DATA_DIR_NAME}${suffix}`);
  }
  assert.equal(existsSync(path.join(home, ".intelliai-not-a-folder")), false);
});
