// Electron keeps the desktop app's own profile in userData, <appData>/<package name>: window state, credentials.bin and
// the "Local State" key safeStorage decrypts it with, the pages' localStorage (language, sidebar, pins, dismissed hints,
// desktop preferences) and every other desktop file. The package was named "openmausbot" before the rename to
// "intelliai", so an upgraded install would start with an empty profile under the new name.
//
// The app keeps using the old folder wherever it exists, rather than copying it: nothing is copied or left half-copied,
// credentials.bin stays next to the very key that encrypted it, and an old copy of the app run again sees the same
// profile. A new install, with no old folder, uses <appData>/intelliai.
import { lstatSync, statSync } from "node:fs";
import path from "node:path";

import { HIDDEN_ARG } from "./open-at-login.mjs";

export const LEGACY_USER_DATA_NAME = "openmausbot";

const same = (a, b) => {
  const left = path.resolve(a), right = path.resolve(b);
  // Windows and macOS compare folder names without case.
  return process.platform === "linux" ? left === right : left.toLowerCase() === right.toLowerCase();
};

/** The pre-rename profile folder to keep using, or null: when it does not exist, or is already the one in use. A link
 * (moved to another drive) counts, even while its target is missing. */
export function legacyUserDataDir({ appData, current }) {
  const legacy = path.join(appData, LEGACY_USER_DATA_NAME);
  if (same(current, legacy)) return null;
  try {
    const info = lstatSync(legacy);
    return info.isDirectory() || info.isSymbolicLink() ? legacy : null;
  } catch {
    return null;
  }
}

/** Through links; false for anything that cannot be read, such as a missing drive or an unreachable share. */
function isFolder(folder) {
  try { return statSync(folder).isDirectory(); } catch { return false; }
}

/** A profile behind a link whose target is missing (its drive is not connected) stops the start: a temporary profile
 * would take the saved keys this session moves into it. Says so, except to nobody at a hidden start. Whether it stopped. */
export function stopForMissingProfile(app, dialog, { argv = process.argv, log = (line) => console.error(line) } = {}) {
  const legacy = legacyUserDataDir({ appData: app.getPath("appData"), current: app.getPath("userData") });
  if (!legacy || isFolder(legacy)) return false;
  const text = `IntelliAI's settings folder is a link to a location that cannot be reached:\n${legacy}\n\nConnect the drive it is on, then start IntelliAI again. Nothing was changed.`;
  if (argv.includes(HIDDEN_ARG)) log(text);
  else dialog.showErrorBox("IntelliAI cannot open its settings", text);
  app.exit(1);
  return true;
}

/** Points Electron's userData at the pre-rename profile when there is one. Call before anything reads userData (the
 * single-instance lock, sessions and every desktop file live there) and before the app is ready. */
export function keepLegacyUserData(app, { log = () => {} } = {}) {
  const legacy = legacyUserDataDir({ appData: app.getPath("appData"), current: app.getPath("userData") });
  if (!legacy) return null;
  app.setPath("userData", legacy);
  log(`userData: keeping the profile from before the rename at ${legacy}`);
  return legacy;
}
