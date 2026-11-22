// Where this computer keeps IntelliAI's data: ~/.intelliai. Installs from before the rename kept it in the folder named
// LEGACY_DATA_DIR_NAME; the first start after the rename copies that folder once, and never changes or deletes it.
import { cpSync, existsSync, lstatSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

export const DATA_DIR_NAME = ".intelliai";
export const LEGACY_DATA_DIR_NAME = ".openmausbot";

/** Files a running server holds for itself: a copy of one would point at a process or socket that is not there. */
const NOT_COPIED = /\.(?:lease|sock|lock|pid)$/i;

/**
 * ~/.intelliai under `home`. When it is missing and the legacy folder exists, the legacy folder is first copied to a
 * temporary sibling and then renamed into place, so a failure or a second process never leaves a half-copied folder.
 * A failed copy leaves ~/.intelliai absent and the old folder untouched; the app then starts fresh in ~/.intelliai.
 */
export function defaultDataDir(home, { log = (line) => console.warn(line) } = {}) {
  const target = path.join(home, DATA_DIR_NAME);
  migrateLegacyDataDir(home, { log });
  return target;
}

/**
 * Copies the legacy data folder, and the folders named after it (`<legacy>-clean`, `<legacy>-profiles`, a local
 * workspace's `<legacy>-<id>`), each to its new name, once: only on the start that finds ~/.intelliai missing.
 */
export function migrateLegacyDataDir(home, { log = (line) => console.warn(line) } = {}) {
  const target = path.join(home, DATA_DIR_NAME);
  if (existsSync(target) || !isFolder(path.join(home, LEGACY_DATA_DIR_NAME))) return false;
  let siblings = [];
  try { siblings = readdirSync(home).filter((name) => name.startsWith(`${LEGACY_DATA_DIR_NAME}-`) && isFolder(path.join(home, name))); } catch {}
  for (const name of siblings) {
    const renamed = `${DATA_DIR_NAME}${name.slice(LEGACY_DATA_DIR_NAME.length)}`;
    if (!existsSync(path.join(home, renamed))) copyFolder(path.join(home, name), path.join(home, renamed), log);
  }
  return copyFolder(path.join(home, LEGACY_DATA_DIR_NAME), target, log);
}

function isFolder(folder) {
  try { return lstatSync(folder).isDirectory(); } catch { return false; }
}

function copyFolder(legacy, target, log) {
  const staging = `${target}.migrating-${process.pid}-${Date.now()}`;
  try {
    cpSync(legacy, staging, {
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
      rmSync(staging, { recursive: true, force: true });
      return false;
    }
    renameSync(staging, target);
    log(`data: copied ${legacy} to ${target}; the old folder is left as it was`);
    return true;
  } catch (error) {
    try { rmSync(staging, { recursive: true, force: true }); } catch {}
    log(`data: could not copy ${legacy} to ${target} (${error instanceof Error ? error.message : String(error)}); the old folder is left as it was`);
    return false;
  }
}

/** Whether a folder name is this app's data folder, new name or legacy. */
export function isDataDirName(name) {
  return name === DATA_DIR_NAME || name === LEGACY_DATA_DIR_NAME;
}
