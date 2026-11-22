export const DATA_DIR_NAME: ".intelliai";
export const LEGACY_DATA_DIR_NAME: ".openmausbot";
export interface DataHomeOptions {
  log?: (line: string) => void;
  /** Whether a running app or server holds the legacy folder; defaults to its data-folder lease. */
  inUse?: (folder: string) => boolean;
  /** Tests only: the recursive copy (fs.cpSync). */
  copy?: typeof import("node:fs").cpSync;
}
/** The data folder under `home`, decided once per process: ~/.intelliai, copied once from the legacy folder when it is
 * missing; the legacy folder itself while it is in use or when the copy failed. The legacy folder is never changed. */
export function defaultDataDir(home: string, options?: DataHomeOptions): string;
/** defaultDataDir without the per-process memory. */
export function resolveDataDir(home: string, options?: DataHomeOptions): string;
export function migrateLegacyDataDir(home: string, options?: DataHomeOptions): boolean;
export function legacyInUse(folder: string): boolean;
export function isDataDirName(name: string): boolean;
