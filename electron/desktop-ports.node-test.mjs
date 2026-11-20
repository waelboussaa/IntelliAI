import assert from "node:assert/strict";
import { test } from "node:test";

import { desktopPorts } from "./desktop-ports.mjs";

test("OMB_DESKTOP_PORTS moves the desktop app off its usual ports; anything unusable keeps them", () => {
  assert.deepEqual([...desktopPorts({})], [8799, 18799, 28799]);
  assert.deepEqual([...desktopPorts({ OMB_DESKTOP_PORTS: "38799, 48799" })], [38799, 48799]);
  for (const bad of ["", " ", "80", "8799,abc", "70000", "1.5"]) assert.deepEqual([...desktopPorts({ OMB_DESKTOP_PORTS: bad })], [8799, 18799, 28799], bad);
  assert.deepEqual([...desktopPorts({ OMB_DESKTOP_PORTS: "38799,38799" })], [8799, 18799, 28799], "a repeated port is a mistake");
});
