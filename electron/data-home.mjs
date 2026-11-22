// Where this computer keeps IntelliAI's data: ~/.intelliai. Installs from before the rename kept it in the folder named
// LEGACY_DATA_DIR_NAME; a start after the rename copies that folder once, and never changes or deletes it.
import { cpSync, existsSync, lstatSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

import { describeDataDirLease } from "./data-dir-lease.mjs";

export const DATA_DIR_NAME = ".intelliai";
export const LEGACY_DATA_DIR_NAME = ".openmausbot";

/** Files a running server holds for itself: a copy of one would point at a process or socket that is not there. */
const NOT_COPIED = /\.(?:lease|sock|lock|pid)$/i;

/** What ensureDataHome decided, per home, for the life of a process: a copy that waits never switches folders mid-run. */
const chosen = new Map();

/**
 * The data folder to use under `home`, READ-ONLY: it never copies, creates or writes anything, so a tool, test or script
 * that only imports the server's modules cannot make a copy of someone's data (a stale ~/.intelliai would later block
 * the real copy and hide newer data). After ensureDataHome in this process, its answer; otherwise ~/.intelliai when it
 * exists, the legacy folder when only that exists (nothing is lost before the copy), else ~/.intelliai.
 */
export function defaultDataDir(home) {
  const key = path.resolve(home);
  if (chosen.has(key)) return chosen.get(key);
  const target = path.join(home, DATA_DIR_NAME);
  const legacy = path.join(home, LEGACY_DATA_DIR_NAME);
  return !existsSync(target) && isFolder(legacy) ? legacy : target;
}

/**
 * Only for the real start of the app, its server or a CLI command that starts one, before anything reads the data
 * folder. Decides once per process, copying the legacy folder when ~/.intelliai is missing:
 * - the legacy folder is copied to a temporary sibling and renamed into place, so a failure or a second process never
 *   leaves a half-copied folder, and ~/.intelliai is used;
 * - while a running app or server holds the legacy folder (a live lease), nothing is copied and the legacy folder is
 *   used as it is, so a database in the middle of a write is never copied; a later start copies it;
 * - when the copy fails, ~/.intelliai is not created and this run uses the legacy folder; the next start tries again.
 * The legacy folder is never changed or deleted.
 */
export function ensureDataHome(home, options = {}) {
  const key = path.resolve(home);
  if (!chosen.has(key)) chosen.set(key, resolveDataDir(home, options));
  return chosen.get(key);
}

/** ensureDataHome without the per-process memory: decides again from what is on disk now, and may copy. */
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
 * Copies the legacy data folder, and the folders named after it (`<legacy>-clean`, `<legacy>-profiles`, a local
 * workspace's `<legacy>-<id>`), each to its new name, once: only on a start that finds ~/.intelliai missing and the
 * legacy folder not in use. Whether ~/.intelliai is now there from this copy.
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
