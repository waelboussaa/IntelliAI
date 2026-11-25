// The Microsoft Store package: `pnpm package:store` (after package:win:stage). Partner Center's Product identity page
// gives the three values; the Store rejects an upload whose identity differs, and signs the package itself.
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const STORE_IDENTITY = {
  identityName: "STORE_IDENTITY_NAME",
  publisher: "STORE_PUBLISHER",
  publisherDisplayName: "STORE_PUBLISHER_DISPLAY_NAME",
};

/** electron-builder `-c.appx.*` arguments from the environment; throws naming every missing value. */
export function storeIdentityArgs(env = process.env) {
  const missing = Object.values(STORE_IDENTITY).filter((name) => !(env[name] ?? "").trim());
  if (missing.length) throw new Error(`The Store package needs ${missing.join(", ")} from Partner Center (Product identity)`);
  const publisher = env.STORE_PUBLISHER.trim();
  if (!publisher.startsWith("CN=")) throw new Error(`STORE_PUBLISHER must be Partner Center's "Package/Identity/Publisher" value, starting with CN=`);
  return Object.entries(STORE_IDENTITY).map(([key, name]) => `-c.appx.${key}=${env[name].trim()}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = spawnSync("electron-builder", ["--win", "appx", "--x64", "--publish", "never", ...storeIdentityArgs()],
    { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32" });
  process.exit(result.status ?? 1);
}
