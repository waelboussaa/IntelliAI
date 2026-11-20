import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { launchRestartableServer, type RestartableServer } from "./testing/restartable-server.ts";

// Boots a real server in a temporary home and proves the local-only edition makes no request to an upstream host: the
// fail-closed guard (server/local-only-guard.ts) logs one "[local-only] refused" line for every attempt, from fetch,
// http(s) or a raw socket alike, so an empty count after boot and after the switched-off routes means none was tried.
describe("a booted local-only server", () => {
  let server: RestartableServer;
  beforeAll(async () => { server = await launchRestartableServer(); }, 60_000);
  afterAll(async () => { await server?.close(); });

  it("tells the UI what is switched off, refuses upstream-only routes, and never contacts an upstream host", async () => {
    const config = await (await fetch(`${server.url}/api/config`)).json() as { localOnly?: { enabled: boolean; unavailable: string[] } };
    expect(config.localOnly?.enabled).toBe(true);
    expect(config.localOnly?.unavailable).toEqual(expect.arrayContaining(["cloudAccount", "phoneLink", "publishedPages", "teamLibrary", "bugReports"]));
    const library = await fetch(`${server.url}/api/team-library/catalog`);
    expect(library.status).toBe(503);
    expect(await library.json()).toMatchObject({ localOnly: true });
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    const log = readFileSync(server.logPath, "utf8");
    expect(log.match(/\[local-only\] refused request to \S+/g) ?? []).toEqual([]);
    expect(log).not.toMatch(/openmausbot\.com|mausbot\.(page|cloud|si)|milindsoni201|posthog/i);
  }, 60_000);
});
