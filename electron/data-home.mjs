// Where this computer keeps IntelliAI's data: ~/.intelliai for a new install. An install from before the rename keeps
// using its folder, LEGACY_DATA_DIR_NAME, in place: no start copies, renames or deletes it. user-data-home.mjs follows the
// same rule for Electron's profile. The copying functions below are kept for a later migration and no start calls them.
import { cpSync, existsSync, lstatSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

import { describeDataDirLease } from "./data-dir-lease.mjs";

export const DATA_DIR_NAME = ".intelliai";
export const LEGACY_DATA_DIR_NAME = ".openmausbot";

/** Files a running server holds for itself: a copy of one would point at a process or socket that is not there. */
const NOT_COPIED = /\.(?:lease|sock|lock|pid)$/i;

/** What ensureDataHome decided, per home, for the life of a process: a run never switches folders. */
const chosen = new Map();

/**
 * The data folder to use under `home`, READ-ONLY: it never copies, creates or writes anything, so a tool, test or script
 * that only imports the server's modules cannot make a ~/.intelliai (a stale one would hide the legacy folder and its
 * newer data). After ensureDataHome in this process, its answer; otherwise ~/.intelliai when it exists, the legacy folder
 * when only that exists, else ~/.intelliai. A legacy folder that is a link (data moved to another drive) counts as
 * existing even while its target is missing: the start then fails and says so, instead of making an empty ~/.intelliai
 * that would hide the data from then on.
 */
export function defaultDataDir(home) {
  const key = path.resolve(home);
  if (chosen.has(key)) return chosen.get(key);
  const target = path.join(home, DATA_DIR_NAME);
  const legacy = path.join(home, LEGACY_DATA_DIR_NAME);
  return !existsSync(target) && isFolderOrLink(legacy) ? legacy : target;
}

/**
 * Only for the real start of the app, its server or a CLI command that starts one, before anything reads the data
 * folder: defaultDataDir's answer, fixed for the life of the process. It copies, creates and writes nothing.
 */
export function ensureDataHome(home) {
  const key = path.resolve(home);
  if (!chosen.has(key)) chosen.set(key, defaultDataDir(home));
  return chosen.get(key);
}

/** Not called by any start: what a start did when it copied. ~/.intelliai after copying the legacy folder there; the
 * legacy folder while it is in use or when the copy failed. */
export function resolveDataDir(home, { log = (line) => console.warn(line), inUse = legacyInUse, copy } = {}) {
  const target = path.join(home, DATA_DIR_NAME);
  const legacy = path.join(home, LEGACY_DATA_DIR_NAME);
  if (existsSync(target) || !isFolder(legacy)) return target;
  if (inUse(legacy)) {
    log(`data: ${legacy} is in use by a running copy of the app or its server; using it as it is this time, and copying it to ${target} on a later start`);
    return legacy;
  }
  return migrateLegacyDataDir(home, { log, inUse: () => false, copy }) ? target : legacy;
}

/**
 * Not called by any start. Copies the legacy data folder, and the folders named after it (`<legacy>-clean`,
 * `<legacy>-profiles`, a local workspace's `<legacy>-<id>`), each to its new name, once: only when ~/.intelliai is
 * missing and the legacy folder is not in use. Whether ~/.intelliai is now there from this copy.
 */
export function migrateLegacyDataDir(home, { log = (line) => console.warn(line), inUse = legacyInUse, copy = cpSync } = {}) {
  const target = path.join(home, DATA_DIR_NAME);
  const legacy = path.join(home, LEGACY_DATA_DIR_NAME);
  if (existsSync(target) || !isFolder(legacy) || inUse(legacy)) return false;
  let siblings = [];
  try { siblings = readdirSync(home).filter((name) => name.startsWith(`${LEGACY_DATA_DIR_NAME}-`) && isFolder(path.join(home, name))); } catch {}
  for (const name of siblings) {
    const renamed = `${DATA_DIR_NAME}${name.slice(LEGACY_DATA_DIR_NAME.length)}`;
    if (!existsSync(path.join(home, renamed))) copyFolder(path.join(home, name), path.join(home, renamed), log, copy);
  }
  return copyFolder(legacy, target, log, copy);
}

/** A live lease: the app or server that wrote it is still running on this computer (a running copy writes its lease
 * whole, so an unreadable one is left over, not live). */
export function legacyInUse(folder) {
  try {
    return describeDataDirLease(folder).state === "alive";
  } catch {
    return false;
  }
}

function isFolder(folder) {
  try { return lstatSync(folder).isDirectory(); } catch { return false; }
}

function isFolderOrLink(folder) {
  try {
    const info = lstatSync(folder);
    return info.isDirectory() || info.isSymbolicLink();
  } catch {
    return false;
  }
}

function copyFolder(legacy, target, log, copy) {
  const staging = `${target}.migrating-${process.pid}-${Date.now()}`;
  try {
    copy(legacy, staging, {
      recursive: true, errorOnExist: false, force: false, preserveTimestamps: true, verbatimSymlinks: true,
      filter: (source) => {
        if (NOT_COPIED.test(source)) return false;
        try {
          const info = lstatSync(source);
          return info.isDirectory() || info.isFile() || info.isSymbolicLink();
        } catch {
          return false;
        }
      },
    });
    if (existsSync(target)) {
      // Another start finished the same copy first.
      rmSync(staging, { recursive: true, force: true });
      return true;
    }
    renameSync(staging, target);
    log(`data: copied ${legacy} to ${target}; the old folder is left as it was`);
    return true;
  } catch (error) {
    try { rmSync(staging, { recursive: true, force: true }); } catch {}
    log(`data: could not copy ${legacy} to ${target} (${error instanceof Error ? error.message : String(error)}); using the old folder this time and trying again on the next start`);
    return false;
  }
}

/** Whether a folder name is this app's data folder, new name or legacy. */
export function isDataDirName(name) {
  return name === DATA_DIR_NAME || name === LEGACY_DATA_DIR_NAME;
}
