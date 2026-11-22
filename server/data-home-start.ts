// Where a server starts, and only there, the pre-rename data folder is copied (electron/data-home.mjs ensureDataHome);
// importing any other module never copies, as defaultDataDir is read-only. Each start pins the folder it chose in
// OMB_DATA_DIR before config.ts binds DATA_DIR, so this process and every child use the same folder.
import { ensureDataHome } from "../electron/data-home.mjs";
import { dataHome } from "./data-dir.ts";

/** A server started on its own: index.ts imports server-data-home.ts, which calls this before config.ts. */
export function startDataHome(env: NodeJS.ProcessEnv = process.env, home: () => string = dataHome): string {
  if (!env.OMB_DATA_DIR) env.OMB_DATA_DIR = ensureDataHome(home());
  return env.OMB_DATA_DIR;
}

const NOT_A_START = new Set(["--help", "-h", "--version", "-v"]);

/** Whether these CLI arguments start a server (start, setup, serve, or the bare command) on the default data folder. */
export function cliStartsServerOnDefaultFolder(argv: readonly string[]): boolean {
  if (argv.some((arg) => arg === "--data-dir" || arg.startsWith("--data-dir="))) return false;
  const first = argv[0];
  if (first === undefined) return true;
  if (first.startsWith("-")) return !NOT_A_START.has(first);
  return first === "start" || first === "setup" || first === "serve";
}

/** The CLI's start: openmausbot.ts imports cli-data-home.ts, which calls this before cli.ts loads config.ts. */
export function startCliDataHome(argv: readonly string[], env: NodeJS.ProcessEnv = process.env, home: () => string = dataHome): string | null {
  return cliStartsServerOnDefaultFolder(argv) ? startDataHome(env, home) : null;
}
