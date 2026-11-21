import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { LOCAL_ONLY } from "./edition.mjs";

const require = createRequire(import.meta.url);
process.argv.push("--omb-company-desktop=1", "--omb-local-origin=http://127.0.0.1:1");
globalThis.location = { origin: "http://127.0.0.1:1" };
globalThis.navigator ??= { userActivation: { isActive: false } };
const exposed = { api: null };
const electronEntry = require.resolve("electron");
require.cache[electronEntry] = { id: electronEntry, filename: electronEntry, loaded: true, exports: {
  ipcRenderer: { on: () => undefined, removeListener: () => undefined, invoke: async () => undefined, send: () => undefined, sendSync: () => undefined },
  contextBridge: { exposeInMainWorld: (_name, api) => { exposed.api = api; } },
  webUtils: { getPathForFile: () => "" },
} };
require("./preload.cjs");

const source = readFileSync(new URL("./preload.cjs", import.meta.url), "utf8");
const UPSTREAM = [...source.match(/const UPSTREAM_BRIDGES = new Set\(\[([^\]]*)\]\)/)[1].matchAll(/"([^"]+)"/g)].map((found) => found[1]);

test("the preload's local-only switch is the edition's", () => {
  assert.match(source, new RegExp(`const LOCAL_ONLY = ${LOCAL_ONLY};`));
});

test("no page of the local-only edition gets a bridge to an upstream service: cloud, plans, accounts, organization, phone pairing", () => {
  assert.deepEqual(UPSTREAM.sort(), ["accountSheet", "accounts", "cloudAccount", "cloudAdd", "cloudPlan", "cloudSendPage", "companion", "companionAccount",
    "companyBackups", "organization", "placesTogether", "twoPlaces", "updatesConsent"]);
  for (const key of UPSTREAM) assert.equal(exposed.api[key], undefined, key);
  for (const key of ["app", "platform", "workspaces", "openExternal", "desktopLanguage", "desktopNotices", "updater", "appUpdate"]) assert.notEqual(exposed.api[key], undefined, key);
});
