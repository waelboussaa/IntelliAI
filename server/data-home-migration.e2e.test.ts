// An install from before the rename keeps everything in ~/.openmausbot. Started with that folder in its home and no
// OMB_DATA_DIR, the server copies it once to ~/.intelliai and runs from the copy: every bot, conversation, message and
// setting is there, and the old folder is byte for byte as it was. Every folder here is a temporary home: the old
// install is made by a first server, then copied into a second home, so the server under test only ever sees a copy.
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, it } from "vitest";

import { LEGACY_DATA_DIR_NAME } from "../electron/data-home.mjs";
import { verificationServerArgs, verificationServerEnvironment } from "../scripts/control-omb.ts";
import { removeTempDir, waitForExit } from "./testing/cleanup.ts";
import { hostTimeout } from "./testing/host-timeout.ts";
import { freePortBlock } from "./testing/ports.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const homes: string[] = [];
const children: ChildProcess[] = [];
afterAll(async () => {
  for (const child of children) await waitForExit(child, { signal: "SIGTERM", graceMs: 15_000 });
  for (const home of homes) await removeTempDir(home);
});

/** Every file under `dir` by relative path, with its sha256: what "unchanged" means here. */
function fingerprint(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (at: string) => {
    for (const name of readdirSync(at)) {
      const full = join(at, name);
      const info = statSync(full);
      if (info.isDirectory()) walk(full);
      else if (info.isFile()) out[relative(dir, full)] = createHash("sha256").update(readFileSync(full)).digest("hex");
    }
  };
  walk(dir);
  return out;
}

/** A server whose home is `home`; `dataDir` set only for the old install, as the app set it before the rename. */
async function startServer(home: string, dataDir?: string) {
  const port = await freePortBlock([0, 1]);
  const env = verificationServerEnvironment(process.env, join(home, "fixture"), port);
  Object.assign(env, { HOME: home, USERPROFILE: home, FAKE_CLAUDE_DUMP: join(home, "fake-claude-dump.json") });
  if (dataDir) env.OMB_DATA_DIR = dataDir;
  else delete env.OMB_DATA_DIR;
  mkdirSync(env.TEMP!, { recursive: true });
  let stderr = "";
  const child = spawn(process.execPath, verificationServerArgs(env), { cwd: ROOT, env, stdio: ["ignore", "ignore", "pipe"] });
  child.stderr!.on("data", (chunk) => { stderr += chunk; });
  children.push(child);
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + hostTimeout(30_000);
  for (;;) {
    if (child.exitCode !== null) throw new Error(`the server exited before it was ready\n${stderr}`);
    try { if ((await fetch(`${url}/api/health`)).ok) break; } catch { /* not listening yet */ }
    if (Date.now() > deadline) throw new Error(`the server did not become ready\n${stderr}`);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  const api = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(url + path, { method, headers: { origin: url, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    expect(response.ok, `${method} ${path}`).toBe(true);
    return response.json() as Promise<any>;
  };
  return { child, api, stderr: () => stderr };
}

const bots = async (api: (method: string, path: string) => Promise<any>) =>
  ((await api("GET", "/api/bots?messages=50")).bots as Array<{ id: string; name: string; tasks?: Array<{ threadId: string; title?: string }> }>)
    .map((bot) => ({ id: bot.id, name: bot.name, threads: (bot.tasks ?? []).map((task) => task.threadId).sort() }))
    .sort((a, b) => a.id.localeCompare(b.id));
const lines = async (api: (method: string, path: string) => Promise<any>, threadId: string) =>
  ((await api("GET", `/api/threads/${threadId}/messages?limit=50`)).messages as Array<{ role: string; text?: string }>)
    .map((message) => `${message.role}: ${message.text ?? ""}`);

it("an install from before the rename keeps every bot, conversation, message and setting, and its old folder is untouched", async () => {
  // The old install, made by the app as it was: its data in ~/.openmausbot.
  const made = mkdtempSync(join(tmpdir(), "intelliai-migration-made-"));
  homes.push(made);
  const legacyMade = join(made, LEGACY_DATA_DIR_NAME);
  mkdirSync(legacyMade, { recursive: true });
  writeFileSync(join(legacyMade, "config.json"), JSON.stringify({ language: "fr", instances: { claude: {
    driver: "claudeAgent", displayName: "Fixture Claude", config: { cli: join(ROOT, "server", "testing", "fake-claude-cli.ts") } } } }, null, 2));
  const old = await startServer(made, legacyMade);
  const { bot } = await old.api("POST", "/api/bots", { name: "Ledger" });
  await old.api("POST", "/api/bots", { name: "Scout" });
  const { task } = await old.api("POST", `/api/bots/${bot.id}/tasks`, { title: "Second chat" });
  await old.api("POST", `/api/bots/${bot.id}/messages`, { threadId: bot.threadId, text: "Remember the code MOSS-42." });
  // The person's message, and the bot's reply after it (the greeting is already there before it).
  await expect.poll(async () => {
    const said = await lines(old.api, bot.threadId);
    const asked = said.indexOf("user: Remember the code MOSS-42.");
    return asked >= 0 && said.slice(asked + 1).some((line) => line.startsWith("bot:"));
  }, { timeout: hostTimeout(30_000) }).toBe(true);
  const before = { bots: await bots(old.api), main: await lines(old.api, bot.threadId), second: await lines(old.api, task.threadId) };
  expect(before.bots.map((one) => one.name)).toEqual(expect.arrayContaining(["Ledger", "Scout"]));
  expect(before.main, JSON.stringify(before.main)).toContain("user: Remember the code MOSS-42.");
  await waitForExit(old.child, { signal: "SIGTERM", graceMs: 15_000 });

  // The person's computer after the update: a copy of that folder in a home with no ~/.intelliai yet.
  const home = mkdtempSync(join(tmpdir(), "intelliai-migration-home-"));
  homes.push(home);
  const legacy = join(home, LEGACY_DATA_DIR_NAME);
  cpSync(legacyMade, legacy, { recursive: true });
  const oldFiles = fingerprint(legacy);
  expect(existsSync(join(home, ".intelliai"))).toBe(false);

  const updated = await startServer(home);
  expect(existsSync(join(home, ".intelliai", "config.json")), updated.stderr()).toBe(true);
  expect(await bots(updated.api)).toEqual(before.bots);
  expect(await lines(updated.api, bot.threadId)).toEqual(before.main);
  expect(await lines(updated.api, task.threadId)).toEqual(before.second);
  expect((await updated.api("GET", "/api/config")).language).toBe("fr");
  // The server works in ~/.intelliai: a new bot lands there, never in the old folder.
  await updated.api("POST", "/api/bots", { name: "After the update" });
  await waitForExit(updated.child, { signal: "SIGTERM", graceMs: 15_000 });
  expect(fingerprint(legacy)).toEqual(oldFiles);
}, hostTimeout(120_000));
