// Imported first by main.mjs, so no module can reach an upstream host, or register an upstream IPC handler, before
// the local-only edition's guards are in place: Node's network at once, IPC at once, and Electron's own network (every
// session's fetch and requests, net.fetch, net.request) before anything else runs once the app is ready.
import { app, ipcMain, net, session } from "electron";

import { gateUpstreamIpc } from "./local-only.mjs";
import { guardElectronNet, guardElectronSession, installUpstreamGuard } from "./upstream-guard.mjs";

const log = (line) => console.warn(line);
export const upstreamGuard = installUpstreamGuard({ log });
gateUpstreamIpc(ipcMain);
app.on("session-created", (created) => guardElectronSession(created, { log }));
// Registered before main's own whenReady callback, so it runs first.
void app.whenReady().then(() => {
  guardElectronSession(session.defaultSession, { log });
  guardElectronNet(net, { log });
});
