import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";

import { acquireDataDirLease } from "./data-dir-lease.mjs";
import { DATA_DIR_NAME, defaultDataDir, ensureDataHome, isDataDirName, LEGACY_DATA_DIR_NAME, legacyInUse, migrateLegacyDataDir, resolveDataDir } from "./data-home.mjs";
import { LEGACY_USER_DATA_NAME, keepLegacyUserData, legacyUserDataDir, stopForMissingProfile } from "./user-data-home.mjs";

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

const legacyWith = (home) => {
  const legacy = path.join(home, LEGACY_DATA_DIR_NAME);
  mkdirSync(path.join(legacy, "bots"), { recursive: true });
  writeFileSync(path.join(legacy, "config.json"), '{"theme":"dark"}');
  writeFileSync(path.join(legacy, "bots", "a.json"), "bot a");
  return legacy;
};

test("a failed copy leaves no ~/.intelliai, runs this time on the old folder, and the next start copies it", () => {
  const home = tempHome();
  const legacy = legacyWith(home);
  const before = tree(legacy);
  const lines = [];
  const failing = () => { throw new Error("disk full"); };
  assert.equal(resolveDataDir(home, { log: (line) => lines.push(line), copy: failing }), legacy);
  assert.equal(existsSync(path.join(home, DATA_DIR_NAME)), false, "no empty ~/.intelliai for the app to start fresh in");
  assert.deepEqual(readdirSync(home).filter((name) => name.includes("migrating")), [], "no staging folder left behind");
  assert.match(lines.join("\n"), /using the old folder this time and trying again on the next start/);
  assert.deepEqual(tree(legacy), before);
  assert.equal(resolveDataDir(home, quiet), path.join(home, DATA_DIR_NAME), "the next start copies it");
  assert.deepEqual(tree(path.join(home, DATA_DIR_NAME)), before);
});

test("an old folder a running app or server holds is used as it is, not copied, and copied once it is free", () => {
  const home = tempHome();
  const legacy = legacyWith(home);
  const lease = acquireDataDirLease(legacy);
  try {
    assert.equal(legacyInUse(legacy), true);
    const lines = [];
    assert.equal(resolveDataDir(home, { log: (line) => lines.push(line) }), legacy);
    assert.equal(migrateLegacyDataDir(home, quiet), false);
    assert.equal(existsSync(path.join(home, DATA_DIR_NAME)), false);
    assert.match(lines.join("\n"), /in use by a running copy/);
  } finally {
    lease.release();
  }
  assert.equal(legacyInUse(legacy), false);
  assert.equal(resolveDataDir(home, quiet), path.join(home, DATA_DIR_NAME));
  assert.equal(readFileSync(path.join(home, DATA_DIR_NAME, "config.json"), "utf8"), '{"theme":"dark"}');
  assert.equal(existsSync(path.join(home, DATA_DIR_NAME, "openmausbot-server.lease")), false, "the lease itself is never copied");
});

test("one process keeps one answer: the folder chosen first stays chosen for the whole run", () => {
  const home = tempHome();
  const legacy = legacyWith(home);
  assert.equal(ensureDataHome(home), legacy);
  mkdirSync(path.join(home, DATA_DIR_NAME));
  assert.equal(ensureDataHome(home), legacy, "not switched to ~/.intelliai mid-run");
  assert.equal(defaultDataDir(home), legacy, "readers in the same process see the same answer");
});

test("a start uses the folder that is there: old only, both, or neither, and writes nothing", () => {
  const old = tempHome();
  const legacy = legacyWith(old);
  const before = tree(old);
  assert.equal(ensureDataHome(old), legacy, "an install from before the rename keeps its folder");
  assert.deepEqual(tree(old), before);
  assert.deepEqual(readdirSync(old), [LEGACY_DATA_DIR_NAME], "no ~/.intelliai, no staging folder");

  const both = tempHome();
  legacyWith(both);
  mkdirSync(path.join(both, DATA_DIR_NAME));
  assert.equal(ensureDataHome(both), path.join(both, DATA_DIR_NAME));

  const neither = tempHome();
  assert.equal(ensureDataHome(neither), path.join(neither, DATA_DIR_NAME));
  assert.deepEqual(readdirSync(neither), [], "made by whoever writes first");
});

test("a start uses an old folder that holds a junction, or that a running copy holds, as it is", () => {
  const home = tempHome();
  const legacy = legacyWith(home);
  const outside = path.join(tempHome(), "skills");
  mkdirSync(outside);
  symlinkSync(outside, path.join(legacy, "bots", "skills"), "junction");
  const lease = acquireDataDirLease(legacy);
  try {
    assert.equal(ensureDataHome(home), legacy);
  } finally {
    lease.release();
  }
  assert.ok(lstatSync(path.join(legacy, "bots", "skills")).isSymbolicLink());
  assert.deepEqual(readdirSync(home), [LEGACY_DATA_DIR_NAME]);
});

test("an old folder that is a link is used through it, also while its target is missing, and nothing is created", () => {
  const home = tempHome(), drive = tempHome();
  const moved = legacyWith(drive);
  const link = path.join(home, LEGACY_DATA_DIR_NAME);
  symlinkSync(moved, link, "junction");
  assert.equal(ensureDataHome(home), link);
  assert.equal(readFileSync(path.join(link, "config.json"), "utf8"), '{"theme":"dark"}');
  assert.deepEqual(readdirSync(home), [LEGACY_DATA_DIR_NAME]);

  const unplugged = tempHome(), gone = tempHome();
  const dangling = path.join(unplugged, LEGACY_DATA_DIR_NAME);
  symlinkSync(path.join(gone, "data"), dangling, "junction");
  assert.equal(ensureDataHome(unplugged), dangling);
  assert.throws(() => acquireDataDirLease(dangling), /cannot create its data directory/, "the desktop's first step fails and says so");
  // What an older folder name is renamed over, if anything: never the link.
  const older = path.join(unplugged, ".opengrokbot");
  mkdirSync(older);
  writeFileSync(path.join(older, "keep.txt"), "keep");
  assert.throws(() => acquireDataDirLease(dangling, { legacyDataDir: older }), /cannot create its data directory/);
  assert.equal(readFileSync(path.join(older, "keep.txt"), "utf8"), "keep");
  assert.ok(lstatSync(dangling).isSymbolicLink());
  assert.deepEqual(readdirSync(unplugged).sort(), [".opengrokbot", LEGACY_DATA_DIR_NAME].sort());
  assert.deepEqual(readdirSync(gone), [], "nothing is created where the link points");

  const file = tempHome();
  writeFileSync(path.join(file, LEGACY_DATA_DIR_NAME), "not a folder");
  assert.equal(ensureDataHome(file), path.join(file, DATA_DIR_NAME));
});

test("defaultDataDir only reads: it never copies, creates or writes", () => {
  const home = tempHome();
  const legacy = legacyWith(home);
  const before = readdirSync(home).sort();
  for (let i = 0; i < 3; i++) assert.equal(defaultDataDir(home), legacy);
  assert.deepEqual(readdirSync(home).sort(), before, "no ~/.intelliai, no staging folder");
  assert.equal(ensureDataHome(home), legacy, "a start does not copy either");
  assert.deepEqual(readdirSync(home).sort(), before);
  const fresh = tempHome();
  assert.equal(defaultDataDir(fresh), path.join(fresh, DATA_DIR_NAME), "a new install: ~/.intelliai, still not created");
  assert.deepEqual(readdirSync(fresh), []);
});

test("every start chooses through ensureDataHome, and nothing in the app or server calls the copying functions", () => {
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  assert.match(read("./main.mjs"), /process\.env\.OMB_DATA_DIR \|\| ensureDataHome\(app\.getPath\("home"\)\)/);
  const index = read("../server/index.ts");
  assert.ok(index.indexOf('import "./server-data-home.ts";') < index.indexOf("./config.ts"), "the server's start runs before config.ts");
  const cli = read("../server/openmausbot.ts");
  assert.ok(cli.indexOf('import "./cli-data-home.ts";') < cli.indexOf('from "./cli.ts"'), "the CLI's start runs before cli.ts loads config.ts");
  assert.match(read("../server/data-home-start.ts"), /ensureDataHome\(home\(\)\)/);
  assert.match(read("../server/server-launcher.ts"), /process\.env\.OMB_DATA_DIR \|\| ensureDataHome\(homedir\(\)\)/);
  assert.match(read("./data-home.mjs"), /chosen\.set\(key, defaultDataDir\(home\)\)/);
  const callers = [];
  for (const dir of ["./", "../server/"]) {
    const root = new URL(dir, import.meta.url);
    for (const name of readdirSync(root, { recursive: true })) {
      if (!/\.(?:mjs|cjs|ts)$/.test(name) || /test\.|node_modules|data-home\.mjs$/.test(name)) continue;
      if (/migrateLegacyDataDir|resolveDataDir\(/.test(readFileSync(new URL(name.replaceAll("\\", "/"), root), "utf8"))) callers.push(dir + name);
    }
  }
  assert.deepEqual(callers, []);
});

test("Electron's profile: the pre-rename userData folder is kept where it exists, and a new install uses the new one", () => {
  const appData = tempHome();
  const fresh = path.join(appData, "intelliai");
  assert.equal(LEGACY_USER_DATA_NAME, "openmausbot");
  assert.equal(legacyUserDataDir({ appData, current: fresh }), null, "no old profile: nothing to keep");
  const old = path.join(appData, "openmausbot");
  mkdirSync(old);
  for (const [name, body] of [["credentials.bin", "sealed"], ["Local State", '{"os_crypt":{"encrypted_key":"k"}}'], ["window-state.json", "{}"]]) writeFileSync(path.join(old, name), body);
  mkdirSync(path.join(old, "Local Storage", "leveldb"), { recursive: true });
  writeFileSync(path.join(old, "Local Storage", "leveldb", "000003.log"), "omb-language=fr");
  const before = tree(old);
  const paths = { appData, userData: fresh };
  const app = { getPath: (name) => paths[name], setPath: (name, value) => { paths[name] = value; } };
  assert.equal(keepLegacyUserData(app), old);
  assert.equal(paths.userData, old, "credentials.bin stays next to the Local State key that decrypts it");
  assert.deepEqual(tree(old), before, "nothing in the old profile is changed");
  assert.equal(existsSync(fresh), false, "no second profile is made");
  assert.equal(keepLegacyUserData(app), null, "already in use: nothing to do");
  writeFileSync(path.join(appData, "file-not-folder"), "");
  assert.equal(legacyUserDataDir({ appData: path.join(appData, "file-not-folder"), current: fresh }), null);
});

/** A fake Electron app and dialog over `appData`, recording what a start does. */
function fakeStart(appData) {
  const paths = { appData, userData: path.join(appData, "intelliai") }, did = { set: [], boxes: [], exits: [], logged: [] };
  const app = { getPath: (name) => paths[name], setPath: (name, value) => { paths[name] = value; did.set.push(value); }, exit: (code) => did.exits.push(code) };
  const dialog = { showErrorBox: (...args) => did.boxes.push(args) };
  // As user-data-early.mjs starts.
  const start = (argv = ["IntelliAI.exe"]) => {
    if (!stopForMissingProfile(app, dialog, { argv, log: (line) => did.logged.push(line) })) keepLegacyUserData(app);
  };
  return { start, did };
}

test("a pre-rename profile that is a link is used through it", () => {
  const appData = tempHome(), drive = tempHome();
  writeFileSync(path.join(drive, "credentials.bin"), "sealed");
  symlinkSync(drive, path.join(appData, "openmausbot"), "junction");
  const { start, did } = fakeStart(appData);
  start();
  assert.deepEqual(did, { set: [path.join(appData, "openmausbot")], boxes: [], exits: [], logged: [] });
  assert.equal(readFileSync(path.join(did.set[0], "credentials.bin"), "utf8"), "sealed");
  assert.deepEqual(readdirSync(appData), ["openmausbot"], "no second profile");
});

test("a profile link whose drive is missing stops the start, with a message, and makes no profile", () => {
  const appData = tempHome(), drive = tempHome();
  const link = path.join(appData, "openmausbot");
  symlinkSync(path.join(drive, "profile"), link, "junction");
  const shown = fakeStart(appData);
  shown.start();
  assert.deepEqual(shown.did.exits, [1]);
  assert.equal(shown.did.boxes.length, 1);
  assert.ok(shown.did.boxes[0][1].includes(link) && shown.did.boxes[0][1].includes("Connect the drive"));
  assert.deepEqual(shown.did.set, []);
  const hidden = fakeStart(appData);
  hidden.start(["IntelliAI.exe", "--omb-hidden"]);
  assert.deepEqual(hidden.did.boxes, [], "a hidden start shows no box");
  assert.deepEqual(hidden.did.exits, [1]);
  assert.ok(hidden.did.logged[0].includes(link));
  assert.deepEqual(hidden.did.set, []);
  assert.ok(lstatSync(link).isSymbolicLink());
  assert.deepEqual([readdirSync(appData), readdirSync(drive)], [["openmausbot"], []]);

  // A link that fails another way than "not found": one that leads to itself.
  const looped = tempHome();
  symlinkSync(path.join(looped, "openmausbot"), path.join(looped, "openmausbot"), "junction");
  const loop = fakeStart(looped);
  loop.start(["IntelliAI.exe", "--omb-hidden"]);
  assert.deepEqual([loop.did.exits, loop.did.boxes, loop.did.set], [[1], [], []]);
});

test("a plain profile folder, or none, starts as before without a message", () => {
  const plain = tempHome();
  mkdirSync(path.join(plain, "openmausbot"));
  const kept = fakeStart(plain);
  kept.start();
  assert.deepEqual(kept.did, { set: [path.join(plain, "openmausbot")], boxes: [], exits: [], logged: [] });
  const fresh = fakeStart(tempHome());
  fresh.start();
  assert.deepEqual(fresh.did, { set: [], boxes: [], exits: [], logged: [] });
});

test("main.mjs settles userData right after the network guard, before any module that reads it", () => {
  const main = readFileSync(new URL("./main.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.deepEqual(main.split("\n").slice(0, 2), ['import "./local-only-guard.mjs";', 'import "./user-data-early.mjs";']);
  assert.doesNotMatch(readFileSync(new URL("./local-only-guard.mjs", import.meta.url), "utf8"), /userData/);
  const early = readFileSync(new URL("./user-data-early.mjs", import.meta.url), "utf8");
  assert.match(early, /if \(!stopForMissingProfile\(app, dialog\)\) keepLegacyUserData\(app\);/);
});
