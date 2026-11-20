// The local-only edition's answer for the upstream services it switches off (see edition.mjs): one shape every caller
// can read, and the IPC channels that belong only to those services.
import { LOCAL_ONLY } from "./edition.mjs";

/** What a switched-off upstream service answers: never retried, never an error toast. */
export const LOCAL_ONLY_UNAVAILABLE = Object.freeze({ status: "unavailable", reason: "local-only", message: "local-only" });

/** IPC channel prefixes that serve only upstream cloud services: cloud account, plans and moves to a Cloud, the
 * organisation portal and its backups, and the phone link (its account, relay and sidecar). */
export const UPSTREAM_IPC_PREFIXES = Object.freeze(["cloud-account:", "cloud-plan:", "cloud-send:", "organization:", "company-backups:", "companion-account:", "companion:"]);

export function upstreamIpcChannel(channel) {
  return typeof channel === "string" && UPSTREAM_IPC_PREFIXES.some((prefix) => channel.startsWith(prefix));
}

export class LocalOnlyError extends Error {
  constructor(feature) {
    super(`IntelliAI is local-only: ${feature} is switched off.`);
    this.name = "LocalOnlyError";
    this.code = "local-only";
    this.feature = feature;
  }
}

/**
 * Makes every `handle`/`on` registration of an upstream channel answer LOCAL_ONLY_UNAVAILABLE without running its
 * handler. Installed on ipcMain before any module registers, so no upstream handler can run, whoever registers it.
 */
export function gateUpstreamIpc(ipcMain, { localOnly = LOCAL_ONLY } = {}) {
  if (!localOnly) return ipcMain;
  const handle = ipcMain.handle.bind(ipcMain), on = ipcMain.on.bind(ipcMain);
  ipcMain.handle = (channel, handler) => handle(channel, upstreamIpcChannel(channel) ? () => ({ ...LOCAL_ONLY_UNAVAILABLE }) : handler);
  ipcMain.on = (channel, listener) => on(channel, upstreamIpcChannel(channel) ? () => {} : listener);
  return ipcMain;
}
