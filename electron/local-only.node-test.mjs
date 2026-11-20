import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { resolveCompanionControlPlaneURL } from "./companion-account-service.mjs";
import { normalizeDesktopCompanionEndpoint } from "./desktop-companion-client.mjs";
import { LOCAL_ONLY } from "./edition.mjs";
import { gateUpstreamIpc, LOCAL_ONLY_UNAVAILABLE, LocalOnlyError, upstreamIpcChannel } from "./local-only.mjs";
import { ensureManagedComposioCredentials, managedComposioAccess, managedComposioBrokerUrl, registerManagedComposio } from "./managed-composio.mjs";

const main = readFileSync(new URL("./main.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");

function fakeIpc() {
  const handlers = new Map(), listeners = new Map();
  return { handlers, listeners, handle: (channel, handler) => handlers.set(channel, handler), on: (channel, listener) => listeners.set(channel, listener) };
}

test("this build is the local-only edition", () => {
  assert.equal(LOCAL_ONLY, true);
});

test("upstream IPC channels answer unavailable and never run their handler; every other channel is untouched", async () => {
  const ipc = gateUpstreamIpc(fakeIpc());
  let ran = 0;
  const handler = () => { ran++; return "ran"; };
  const upstream = ["cloud-account:state", "cloud-account:begin", "cloud-plan:upgrade", "cloud-send:move-bots", "organization:begin", "company-backups:create", "companion-account:request-code", "companion:start", "companion:pairing"];
  for (const channel of upstream) ipc.handle(channel, handler);
  for (const channel of ["clipboard:write-text", "update:check", "desktop:capabilities", "companionship:x", "accounts:offered"]) ipc.handle(channel, handler);
  for (const channel of upstream) {
    assert.deepEqual(await ipc.handlers.get(channel)({}), LOCAL_ONLY_UNAVAILABLE, channel);
  }
  assert.equal(ran, 0);
  assert.equal(await ipc.handlers.get("clipboard:write-text")({}), "ran");
  assert.equal(await ipc.handlers.get("companionship:x")({}), "ran");
  let heard = 0;
  ipc.on("company-backups:client-state", () => { heard++; });
  ipc.on("update:offered", () => { heard++; });
  ipc.listeners.get("company-backups:client-state")({});
  ipc.listeners.get("update:offered")({});
  assert.equal(heard, 1);
  assert.equal(upstreamIpcChannel("cloud-accountx"), false);
  assert.equal(new LocalOnlyError("cloud sign-in").code, "local-only");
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
});
