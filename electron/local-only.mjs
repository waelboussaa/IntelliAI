// The local-only edition's answers for the upstream services it switches off (see edition.mjs). Each IPC channel that
// serves only those services answers what its renderer already reads as "nothing here": a signed-out account, a phone
// link that is off, an empty list. A channel that would start upstream work refuses with LocalOnlyError instead.
import { LOCAL_ONLY } from "./edition.mjs";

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

/** The answer for a channel that refuses: the invoke rejects with LocalOnlyError. */
export const REFUSE = Symbol("refuse");

/** src/lib/companion-types.ts CompanionState: the phone link off, no phone paired, and why. */
const companionOff = () => ({ enabled: false, keepAwake: false, port: 0, devices: [], connectedDeviceIds: [], pairing: null, error: "local-only" });
/** src/types/ogb.d.ts CompanionAccountState, as the service answers with no control plane configured. */
const companionAccountOff = () => ({ available: false, status: "signed-out", problem: "unconfigured" });
/** electron/cloud-account.d.mts CloudAccountState and managed-desktop.d.mts ManagedDesktopState: signed out. */
const signedOut = () => ({ status: "signed-out" });
/** electron/cloud-send.d.mts CloudSendNotice: nothing to send, nothing running. */
const sendNoticeOff = () => ({ ready: false, bots: [], updatedBots: [], skills: 0, logins: 0, onePassword: false, settings: 0, signature: "", dismissed: true, running: false, last: null });
const botMoveOff = () => ({ available: false, moving: [] });
/** src/types/ogb.d.ts CompanyBackupState: idle, the daily backup off. */
const backupsOff = () => ({ busy: false, schedule: { enabled: false, status: "off" } });
const nothing = () => undefined;

/** Every gated channel's answer. A channel registered under a gated prefix but missing here refuses. */
export const UPSTREAM_IPC_ANSWERS = Object.freeze({
  ...Object.fromEntries(["state", "start", "stop", "keep-awake", "refresh-tailscale", "tailscale", "tailscale-computers", "route", "notice-dismiss",
    "pairing", "cloud-desktop", "browser-control", "revoke", "pairing-renew", "routes"].map((name) => [`companion:${name}`, companionOff])),
  ...Object.fromEntries(["state", "request-code", "verify-code", "retry", "prepare", "sign-out"].map((name) => [`companion-account:${name}`, companionAccountOff])),

  ...Object.fromEntries(["state", "begin", "signInAgain", "reopen", "cancel", "refresh", "signOut", "openDashboard"].map((name) => [`cloud-account:${name}`, signedOut])),
  "cloud-account:offer": () => null,
  "cloud-account:interest": nothing,
  "cloud-account:signInCancel": nothing,
  "cloud-account:readySeen": nothing,
  "cloud-account:copyCheckoutLink": () => false,
  "cloud-account:sheet": nothing,
  ...Object.fromEntries(["checkout", "reopenCheckout", "signInStart", "signInVerify", "look", "setLook", "connectHome", "connectHomeForPhone", "openTeam",
    "cancelPlan", "keepPlan"].map((name) => [`cloud-account:${name}`, () => REFUSE])),

  "cloud-plan:state": () => ({ status: "none" }),
  "cloud-plan:manage": nothing,
  "cloud-plan:notice-seen": nothing,
  "cloud-plan:room-not-now": () => false,
  "cloud-plan:restart-now": () => "failed",
  ...Object.fromEntries(["upgrade-preview", "upgrade", "cancel", "keep"].map((name) => [`cloud-plan:${name}`, () => REFUSE])),

  "cloud-send:notice": sendNoticeOff,
  "cloud-send:dismiss": sendNoticeOff,
  "cloud-send:move-retry": sendNoticeOff,
  "cloud-send:teams": () => ({ teams: [] }),
  "cloud-send:team-bring": () => ({ bots: [] }),
  "cloud-send:team-bring-move": () => ({ started: false, move: null }),
  "cloud-send:team-bring-status": () => null,
  "cloud-send:team-retry": () => null,
  "cloud-send:team-move": () => null,
  "cloud-send:team-move-coded": () => ({ view: null }),
  "cloud-send:team-open": nothing,
  "cloud-send:open-my-cloud": nothing,
  "cloud-send:bot-move-state": botMoveOff,
  "cloud-send:move-bots": botMoveOff,
  "cloud-send:move-everything": botMoveOff,
  "cloud-send:bot-move-retry": () => null,
  "cloud-send:bot-choices": () => ({ bots: [] }),

  ...Object.fromEntries(["state", "begin", "reopen", "cancel", "refresh", "disconnect"].map((name) => [`organization:${name}`, signedOut])),
  "organization:settings-opened": () => false,

  "company-backups:state": backupsOff,
  "company-backups:configure-schedule": backupsOff,
  "company-backups:list": () => ({ backups: [], usedBytes: 0, limits: { ownerQuotaBytes: 0, retainedSnapshots: 0 } }),
  "company-backups:cancel": nothing,
  "company-backups:client-state": nothing,
  ...Object.fromEntries(["create", "preview", "restore", "delete"].map((name) => [`company-backups:${name}`, () => REFUSE])),
});

/** What a gated channel answers: its table value, or a rejection for a refusing (or unlisted) channel. */
export function upstreamIpcAnswer(channel) {
  const answer = Object.hasOwn(UPSTREAM_IPC_ANSWERS, channel) ? UPSTREAM_IPC_ANSWERS[channel]() : REFUSE;
  return answer === REFUSE ? Promise.reject(new LocalOnlyError(channel.slice(0, channel.indexOf(":")))) : Promise.resolve(answer);
}

/**
 * Makes every `handle`/`on` registration of an upstream channel answer from UPSTREAM_IPC_ANSWERS without running its
 * handler. Installed on ipcMain before any module registers, so no upstream handler can run, whoever registers it.
 */
export function gateUpstreamIpc(ipcMain, { localOnly = LOCAL_ONLY } = {}) {
  if (!localOnly) return ipcMain;
  const handle = ipcMain.handle.bind(ipcMain), on = ipcMain.on.bind(ipcMain);
  ipcMain.handle = (channel, handler) => handle(channel, upstreamIpcChannel(channel) ? () => upstreamIpcAnswer(channel) : handler);
  ipcMain.on = (channel, listener) => on(channel, upstreamIpcChannel(channel)
    ? (event) => {
      const answer = Object.hasOwn(UPSTREAM_IPC_ANSWERS, channel) ? UPSTREAM_IPC_ANSWERS[channel]() : undefined;
      try { if (event) event.returnValue = answer === REFUSE ? undefined : answer; } catch {}
    }
    : listener);
  return ipcMain;
}
