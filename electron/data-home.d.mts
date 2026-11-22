export const DATA_DIR_NAME: ".intelliai";
export const LEGACY_DATA_DIR_NAME: ".openmausbot";
export interface DataHomeOptions {
  log?: (line: string) => void;
  /** Whether a running app or server holds the legacy folder; defaults to its data-folder lease. */
  inUse?: (folder: string) => boolean;
  /** Tests only: the recursive copy (fs.cpSync). */
  copy?: typeof import("node:fs").cpSync;
}
/** The data folder under `home`, READ-ONLY (never copies, creates or writes): ensureDataHome's answer once it ran in
 * this process; otherwise ~/.intelliai when it exists, the legacy folder when only that exists, else ~/.intelliai. */
export function defaultDataDir(home: string): string;
/** Only for the real start of the app, its server or a server-starting CLI command: decides once per process, copying
 * the legacy folder when ~/.intelliai is missing; the legacy folder while it is in use or when the copy failed. */
export function ensureDataHome(home: string, options?: DataHomeOptions): string;
/** ensureDataHome without the per-process memory; may copy. */
export function resolveDataDir(home: string, options?: DataHomeOptions): string;
export function migrateLegacyDataDir(home: string, options?: DataHomeOptions): boolean;
export function legacyInUse(folder: string): boolean;
export function isDataDirName(name: string): boolean;
