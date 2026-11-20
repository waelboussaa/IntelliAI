import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { resolveCompanionControlPlaneURL } from "./companion-account-service.mjs";
import { normalizeDesktopCompanionEndpoint } from "./desktop-companion-client.mjs";
import { LOCAL_ONLY } from "./edition.mjs";
import { gateUpstreamIpc, LocalOnlyError, UPSTREAM_IPC_ANSWERS, upstreamIpcAnswer, upstreamIpcChannel } from "./local-only.mjs";
import { ensureManagedComposioCredentials, managedComposioAccess, managedComposioBrokerUrl, registerManagedComposio } from "./managed-composio.mjs";

const main = readFileSync(new URL("./main.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");

function fakeIpc() {
  const handlers = new Map(), listeners = new Map();
  return { handlers, listeners, handle: (channel, handler) => handlers.set(channel, handler), on: (channel, listener) => listeners.set(channel, listener) };
}

test("this build is the local-only edition", () => {
  assert.equal(LOCAL_ONLY, true);
});

/** Every channel registered under a gated prefix, read from the sources that register them. */
function registeredGatedChannels() {
  const channels = new Set();
  for (const file of readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".mjs") && !/test|fixture/.test(name))) {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
    for (const [, channel] of source.matchAll(/\b(?:ipcMain\.)?(?:handle|on)\(\s*["'`]([a-z-]+:[A-Za-z-]+)["'`]/g)) if (upstreamIpcChannel(channel)) channels.add(channel);
    if (file === "cloud-buy.mjs") for (const [, method] of source.matchAll(/\bhandle\("([A-Za-z]+)"/g)) channels.add(`cloud-account:${method}`);
  }
  const loop = /for \(const method of (\[[^\]]+\])\) \{\n\s+ipcMain\.handle\(`cloud-account:\$\{method\}`/.exec(main);
  assert.ok(loop, "main registers the cloud-account methods in one loop");
  for (const method of JSON.parse(loop[1])) channels.add(`cloud-account:${method}`);
  return channels;
}

test("the answer table names exactly the gated channels the app registers", () => {
  const registered = registeredGatedChannels();
  assert.ok(registered.size > 60, `found ${registered.size}`);
  assert.deepEqual([...registered].filter((channel) => !Object.hasOwn(UPSTREAM_IPC_ANSWERS, channel)).sort(), [], "registered but not in the table");
  assert.deepEqual(Object.keys(UPSTREAM_IPC_ANSWERS).filter((channel) => !registered.has(channel)).sort(), [], "in the table but never registered");
});

/** The required fields of each bridge type a gated channel resolves to (src/lib/companion-types.ts, src/types/ogb.d.ts,
 * electron/cloud-account.d.mts, managed-desktop.d.mts, cloud-send.d.mts). */
const SHAPES = {
  CompanionState: ["enabled", "keepAwake", "port", "devices", "pairing"],
  CompanionAccountState: ["available", "status"],
  CloudAccountState: ["status"],
  ManagedDesktopState: ["status"],
  CloudPlanSnapshot: ["status"],
  CloudSendNotice: ["ready", "bots", "updatedBots", "skills", "logins", "onePassword", "settings", "signature", "dismissed", "running", "last"],
  BotMoveState: ["available", "moving"],
  CompanyBackupState: ["busy"],
};
const shapeOf = (channel) => channel.startsWith("companion:") ? "CompanionState"
  : channel.startsWith("companion-account:") ? "CompanionAccountState"
  : channel.startsWith("organization:") && channel !== "organization:settings-opened" ? "ManagedDesktopState"
  : ["state", "begin", "signInAgain", "reopen", "cancel", "refresh", "signOut", "openDashboard"].map((m) => `cloud-account:${m}`).includes(channel) ? "CloudAccountState"
  : channel === "cloud-plan:state" ? "CloudPlanSnapshot"
  : ["cloud-send:notice", "cloud-send:dismiss", "cloud-send:move-retry"].includes(channel) ? "CloudSendNotice"
  : ["cloud-send:bot-move-state", "cloud-send:move-bots", "cloud-send:move-everything"].includes(channel) ? "BotMoveState"
  : ["company-backups:state", "company-backups:configure-schedule"].includes(channel) ? "CompanyBackupState" : null;

test("each state answer has every required field of its bridge type, in the state the UI reads as off or signed out", async () => {
  for (const channel of Object.keys(UPSTREAM_IPC_ANSWERS)) {
    const shape = shapeOf(channel);
    if (!shape) continue;
    const answer = await upstreamIpcAnswer(channel);
    for (const field of SHAPES[shape]) assert.ok(answer && Object.hasOwn(answer, field), `${channel} (${shape}) lacks ${field}`);
  }
  assert.equal((await upstreamIpcAnswer("companion:state")).enabled, false);
  assert.deepEqual((await upstreamIpcAnswer("companion:state")).devices, []);
  assert.equal((await upstreamIpcAnswer("cloud-account:state")).status, "signed-out");
  assert.equal((await upstreamIpcAnswer("organization:state")).status, "signed-out");
  assert.equal((await upstreamIpcAnswer("companion-account:state")).status, "signed-out");
  assert.equal((await upstreamIpcAnswer("cloud-plan:state")).status, "none");
  const answers = await Promise.all(Object.keys(UPSTREAM_IPC_ANSWERS).map((channel) => upstreamIpcAnswer(channel).catch((error) => error)));
  assert.ok(answers.every((answer) => !(answer && typeof answer === "object" && answer.status === "unavailable")), "no generic unavailable object");
});

test("gated channels answer from the table and never run their handler; actions refuse; other channels are untouched", async () => {
  const ipc = gateUpstreamIpc(fakeIpc());
  let ran = 0;
  const handler = () => { ran++; return "ran"; };
  for (const channel of ["companion:state", "cloud-account:state", "cloud-account:checkout", "company-backups:create", "cloud-account:unknown", "clipboard:write-text", "companionship:x", "accounts:offered"]) ipc.handle(channel, handler);
  assert.deepEqual(await ipc.handlers.get("companion:state")({}), await upstreamIpcAnswer("companion:state"));
  assert.deepEqual(await ipc.handlers.get("cloud-account:state")({}), { status: "signed-out" });
  for (const channel of ["cloud-account:checkout", "company-backups:create", "cloud-account:unknown"]) {
    await assert.rejects(ipc.handlers.get(channel)({}), (error) => error instanceof LocalOnlyError && error.code === "local-only", channel);
  }
  assert.equal(ran, 0);
  assert.equal(await ipc.handlers.get("clipboard:write-text")({}), "ran");
  assert.equal(await ipc.handlers.get("companionship:x")({}), "ran");
  assert.equal(await ipc.handlers.get("accounts:offered")({}), "ran");
  let heard = 0;
  ipc.on("company-backups:client-state", () => { heard++; });
  ipc.on("update:offered", () => { heard++; });
  const syncEvent = { returnValue: "unset" };
  ipc.listeners.get("company-backups:client-state")(syncEvent);
  assert.equal(syncEvent.returnValue, undefined, "a sendSync on a gated channel gets its answer, never hangs");
  ipc.on("companion:state", () => { heard++; });
  const companionSync = {};
  ipc.listeners.get("companion:state")(companionSync);
  assert.equal(companionSync.returnValue.enabled, false);
  ipc.listeners.get("update:offered")({});
  assert.equal(heard, 1);
  assert.equal(upstreamIpcChannel("cloud-accountx"), false);
});

test("the gate is a no-op outside the local-only edition", () => {
  const ipc = fakeIpc();
  const handler = () => "ran";
  gateUpstreamIpc(ipc, { localOnly: false }).handle("cloud-account:state", handler);
  assert.equal(ipc.handlers.get("cloud-account:state"), handler);
});

test("phone link: no control plane in a packaged build, and an upstream override is refused", () => {
  assert.equal(resolveCompanionControlPlaneURL({ isPackaged: true, environment: {} }), "");
  assert.equal(resolveCompanionControlPlaneURL({ isPackaged: false, environment: {} }), "");
  assert.equal(resolveCompanionControlPlaneURL({ isPackaged: true, environment: { OMB_CONTROL_PLANE_URL: "https://accounts.openmausbot.com" } }), "");
  assert.equal(resolveCompanionControlPlaneURL({ isPackaged: true, environment: { OMB_CONTROL_PLANE_URL: "http://127.0.0.1:8787" } }), "http://127.0.0.1:8787");
});

test("remote desktop: a managed upstream companion address is refused, a Tailscale one stays", () => {
  assert.equal(normalizeDesktopCompanionEndpoint(`https://c-${"a".repeat(32)}.openmausbot.com`), "");
  assert.equal(normalizeDesktopCompanionEndpoint(`https://c-${"a".repeat(32)}.mausbot.si`), "");
  assert.equal(normalizeDesktopCompanionEndpoint("my-pc.tail1234.ts.net"), "http://my-pc.tail1234.ts.net:8810");
});

test("connected apps: the managed broker is off, even when configured, and nothing registers", async () => {
  assert.equal(managedComposioBrokerUrl("", true), "", "no default broker in a shipped build");
  assert.equal(managedComposioBrokerUrl("https://openmausbot-composio.milindsoni201.workers.dev", true), "");
  assert.equal(managedComposioAccess("https://openmausbot-composio.milindsoni201.workers.dev", { composioBrokerToken: "a".repeat(64) }), null);
  let fetched = 0;
  const credentials = {};
  await ensureManagedComposioCredentials({ brokerUrl: "https://openmausbot-composio.milindsoni201.workers.dev", credentials, fetchImpl: async () => { fetched++; return new Response("{}"); }, saveCredentials: async () => {} });
  await registerManagedComposio({ brokerUrl: managedComposioBrokerUrl("", true), updateCredentials: async () => { fetched++; } });
  assert.equal(fetched, 0);
  assert.deepEqual(credentials, {});
});

test("main: guards load first, and no cloud account, organisation or phone link starts on its own", () => {
  assert.ok(main.startsWith('import "./local-only-guard.mjs";\n'), "the guard module is main's first import");
  assert.match(main, /function upstreamCloud\(\) \{ return !LOCAL_ONLY && app\.isPackaged && !desktopRemoteAccess; \}/);
  assert.match(main, /if \(cloudAccount\) return cloudAccount;\n  if \(LOCAL_ONLY\) throw new LocalOnlyError\("cloud sign-in"\);/);
  assert.match(main, /if \(managedDesktop\) return managedDesktop;\n  if \(LOCAL_ONLY\) throw new LocalOnlyError\("organization sign-in"\);/);
  assert.match(main, /if \(upstreamCloud\(\)\) \{ void ensureManagedDesktop\(\)\.start\(\)/);
  assert.match(main, /if \(upstreamCloud\(\)\) \{\n    cloudAccountRestoring = true;/);
  assert.match(main, /if \(!LOCAL_ONLY && companionStartsAtLaunch\(/);
  assert.match(main, /createDesktopRing\(\{ allowed: \(\) => upstreamCloud\(\),/);
  const guard = readFileSync(new URL("./local-only-guard.mjs", import.meta.url), "utf8");
  assert.match(guard, /installUpstreamGuard\(/);
  assert.match(guard, /gateUpstreamIpc\(ipcMain\)/);
  assert.match(guard, /app\.on\("session-created", \(created\) => guardElectronSession\(created/);
  assert.match(guard, /app\.whenReady\(\)\.then\(\(\) => \{\s+guardElectronSession\(session\.defaultSession[^\n]*\s+guardElectronNet\(net/);
  assert.ok(main.indexOf("app.whenReady()") > 0, "main's own ready work registers after the guard module's, so it runs after it");
});
