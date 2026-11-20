// Imported first by main.mjs, so no module can reach an upstream host, or register an upstream IPC handler, before
// the local-only edition's guards are in place.
import { ipcMain } from "electron";

import { gateUpstreamIpc } from "./local-only.mjs";
import { installUpstreamGuard } from "./upstream-guard.mjs";

export const upstreamGuard = installUpstreamGuard({ log: (line) => console.warn(line) });
gateUpstreamIpc(ipcMain);
