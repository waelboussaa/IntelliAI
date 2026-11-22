export const DATA_DIR_NAME: ".intelliai";
export const LEGACY_DATA_DIR_NAME: ".openmausbot";
/** ~/.intelliai under `home`, copied once from the legacy folder when it is missing; the legacy folder is never changed. */
export function defaultDataDir(home: string, options?: { log?: (line: string) => void }): string;
export function migrateLegacyDataDir(home: string, options?: { log?: (line: string) => void }): boolean;
export function isDataDirName(name: string): boolean;
