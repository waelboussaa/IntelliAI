import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { WINDOWS_APP_USER_MODEL_ID } from "./app-identity.mjs";
import { createSystemTray, TRAY_GUID } from "./system-tray.mjs";

const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("the AppUserModelId is electron-builder's appId, set on Windows before the app is ready", () => {
  assert.ok(read("../electron-builder.yml").split("\n").includes(`appId: ${WINDOWS_APP_USER_MODEL_ID}`));
  const main = read("./main.mjs");
  const set = main.indexOf('if (process.platform === "win32") app.setAppUserModelId(WINDOWS_APP_USER_MODEL_ID);');
  assert.ok(set > 0 && set < main.indexOf("app.requestSingleInstanceLock()"));
});

test("the tray has IntelliAI's own GUID, never upstream's, and still appears when Windows refuses it", () => {
  assert.notEqual(TRAY_GUID, "889af657-21b5-4ec9-b5d0-cb798cbdfd30");
  assert.match(TRAY_GUID, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const made = [];
  class Tray {
    constructor(_icon, guid) { if (guid) throw new Error("Failed to create tray icon"); made.push(guid); }
    setContextMenu() {} setToolTip() {} on() {}
  }
  createSystemTray({ Tray, Menu: { buildFromTemplate: (value) => value }, nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
    iconPath: "x", getWindow: () => null, onQuit: () => {} });
  assert.deepEqual(made, [undefined]);
});
