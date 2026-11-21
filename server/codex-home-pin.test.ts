import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { pinCodexHome } from "./env-path.ts";

const account = resolve("/accounts/ash");
const sealed = resolve("/tmp/fixture-home");

describe("pinCodexHome", () => {
  it("points Codex at the run's own home when that home is not the account's, so a fixture never reads a real login", () => {
    const env: Record<string, string | undefined> = { HOME: sealed, USERPROFILE: sealed };
    pinCodexHome(env, account);
    expect(env.CODEX_HOME).toBe(join(sealed, ".codex"));
  });

  it("leaves the person's real home, and a CODEX_HOME already set, as they are", () => {
    const own: Record<string, string | undefined> = { HOME: account, USERPROFILE: account };
    pinCodexHome(own, account);
    expect(own.CODEX_HOME).toBeUndefined();
    const chosen: Record<string, string | undefined> = { HOME: sealed, USERPROFILE: sealed, CODEX_HOME: resolve("/elsewhere") };
    pinCodexHome(chosen, account);
    expect(chosen.CODEX_HOME).toBe(resolve("/elsewhere"));
  });

  it("is in place before anything else in each server entry point", async () => {
    const { readFileSync } = await import("node:fs");
    for (const entry of ["index.ts", "openmausbot.ts"]) {
      const source = readFileSync(join(import.meta.dirname, entry), "utf8");
      expect(source.indexOf('import "./codex-home-pin.ts";')).toBeGreaterThan(-1);
      expect(source.indexOf('import "./codex-home-pin.ts";')).toBeLessThan(source.indexOf('from "./cli.ts"') === -1 ? Infinity : source.indexOf('from "./cli.ts"'));
    }
  });
});
