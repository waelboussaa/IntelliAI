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
 * this process; otherwise ~/.intelliai when it exists, the legacy folder (or a link to it, even a dangling one) when only that exists, else
 * ~/.intelliai. */
export function defaultDataDir(home: string): string;
/** Only for the real start of the app, its server or a server-starting CLI command: defaultDataDir's answer, fixed for
 * the life of the process. Never copies, creates or writes. */
export function ensureDataHome(home: string): string;
/** Copies the legacy folder; kept for a later migration, no start calls it or migrateLegacyDataDir. */
export function resolveDataDir(home: string, options?: DataHomeOptions): string;
export function migrateLegacyDataDir(home: string, options?: DataHomeOptions): boolean;
export function legacyInUse(folder: string): boolean;
export function isDataDirName(name: string): boolean;
