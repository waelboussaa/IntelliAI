// The local-only desktop has no managed connected-apps service, so a missing one is never an outage there: the catalog
// asks for the person's own key, and a bot setting itself up is told the same. Real server as the desktop starts it,
// disposable home; every request it makes is recorded, and only the loopback stand-in for Composio is answered.
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

import { verificationServerArgs, verificationServerEnvironment } from "../scripts/control-omb.ts";
import { DEFAULT_MANAGED_COMPOSIO_BROKER_URL } from "../electron/managed-composio.mjs";
import { isBlockedUpstreamUrl } from "../shared/edition.ts";
import { removeTempDir, waitForExit } from "./testing/cleanup.ts";
import { hostTimeout } from "./testing/host-timeout.ts";
import { freePortBlock } from "./testing/ports.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OWNER = randomBytes(32).toString("base64url");
const KEY = "ak_fake_project_key";
const homes: string[] = [];
let child: ChildProcess | null = null;
let composio: Server;
let composioUrl = "";
let keysSeen: string[] = [];

beforeAll(async () => {
  composio = createServer((req, res) => {
    keysSeen.push(String(req.headers["x-api-key"] ?? ""));
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ items: [{ slug: "gmail", name: "Gmail", meta: { description: "mail", logo: "" } }], total_items: 1, current_page: 1, total_pages: 1 }));
  });
  await new Promise<void>((resolve) => composio.listen(0, "127.0.0.1", resolve));
  composioUrl = `http://127.0.0.1:${(composio.address() as AddressInfo).port}/api/v3`;
});
afterEach(async () => {
  if (child) await waitForExit(child, { signal: "SIGTERM" });
  child = null;
  keysSeen = [];
});
afterAll(async () => {
  await new Promise<void>((resolve) => composio.close(() => resolve()));
  for (const home of homes) await removeTempDir(home);
});

async function desktop(extra: Record<string, string> = {}) {
  const home = mkdtempSync(join(tmpdir(), "omb-connectors-local-only-"));
  homes.push(home);
  const data = join(home, "data"), dump = join(home, "dump.json"), requests = join(home, "requests.log"), hook = join(home, "record-fetch.mjs");
  mkdirSync(join(data, "tmp"), { recursive: true });
  writeFileSync(requests, "");
  writeFileSync(hook, `import { appendFileSync } from "node:fs";
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" || input instanceof URL ? String(input) : input.url;
  appendFileSync(${JSON.stringify(requests)}, url + String.fromCharCode(10));
  return new URL(url).hostname === "127.0.0.1" ? real(input, init) : new Response("offline fixture", { status: 503 });
};`);
  writeFileSync(join(data, "config.json"), JSON.stringify({
    instances: { claude: { driver: "claudeAgent", config: { cli: join(ROOT, "server/testing/fake-claude-cli.ts") }, environment: { FAKE_CLAUDE_DUMP: dump } } },
  }));
  const port = await freePortBlock([0, 1]);
  const env = { ...verificationServerEnvironment({ ...process.env, OMB_TEST_DESKTOP_OWNER_TOKEN: OWNER }, data, port), ...extra };
  expect(env.OMB_DESKTOP_PARENT).toBe("1");
  let log = "";
  const started = child = spawn(process.execPath, ["--import", pathToFileURL(hook).href, ...verificationServerArgs(env)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  started.stdout!.on("data", (chunk) => { log += chunk; });
  started.stderr!.on("data", (chunk) => { log += chunk; });
  const api = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { "x-openmausbot-desktop-owner": OWNER, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const reply = await response.json() as any;
    expect(response.status, `${method} ${path}: ${JSON.stringify(reply)}`).toBeLessThan(400);
    return reply;
  };
  const deadline = Date.now() + hostTimeout(30_000);
  for (;;) {
    if (started.exitCode !== null) throw new Error(`the server exited:\n${log}`);
    try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) break; } catch { /* not listening yet */ }
    if (Date.now() > deadline) throw new Error(`the server did not start:\n${log}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { api, dump, requested: () => readFileSync(requests, "utf8").split("\n").filter(Boolean) };
}

const noBroker = (requested: string[]) => {
  expect(isBlockedUpstreamUrl(DEFAULT_MANAGED_COMPOSIO_BROKER_URL)).toBe(true);
  expect(requested.filter((url) => isBlockedUpstreamUrl(url) || url.includes("/v1/installations"))).toEqual([]);
};

it("without a key, asks for one instead of reporting an outage, in the catalog and to a bot setting itself up", async () => {
  const { api, dump, requested } = await desktop({ OMB_COMPOSIO_TOOLKITS_API: composioUrl });
  expect(await api("GET", "/api/connectors/catalog")).toMatchObject({ configured: false, mode: "unavailable", setup: "needs-setup", source: "curated" });

  const { bot } = await api("POST", "/api/bots", { name: "Inbox" });
  await api("POST", `/api/bots/${bot.id}/messages`, { text: "/setup set up my Gmail", threadId: bot.threadId });
  await expect.poll(() => existsSync(dump), { timeout: hostTimeout(30_000) }).toBe(true);
  const { systemPrompt } = JSON.parse(readFileSync(dump, "utf8")) as { systemPrompt: string };
  expect(systemPrompt).toContain("Connected apps are not set up here");
  expect(systemPrompt).not.toContain("Connected apps are not answering right now");
  // The turn must end before the server is stopped.
  await expect.poll(async () => (await api("GET", "/api/bots?messages=0")).bots.find((one: any) => one.id === bot.id)?.busy, { timeout: hostTimeout(30_000) }).toBeFalsy();

  expect(keysSeen, "Composio is not contacted without a key").toEqual([]);
  noBroker(requested());
}, hostTimeout(90_000));

it("with the person's own key, is ready and asks only their Composio project", async () => {
  const { api, requested } = await desktop({ OMB_COMPOSIO_TOOLKITS_API: composioUrl, COMPOSIO_API_KEY: KEY });
  expect(await api("GET", "/api/connectors/catalog")).toMatchObject({ configured: true, mode: "self-hosted", setup: "ready", source: "api" });
  expect(new Set(keysSeen)).toEqual(new Set([KEY]));
  noBroker(requested());
}, hostTimeout(60_000));
