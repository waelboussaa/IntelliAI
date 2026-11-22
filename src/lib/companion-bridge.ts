import type { CompanionBridge } from "@/components/PhoneSetupFlow";

// Its own module so the sidebar's phone button can read the phone's state without loading the setup flow and its QR code.
export const companionBridge = (): CompanionBridge | null =>
  // SAFETY: the preload owns this narrow bridge; browser builds are guarded by the optional lookup.
  (globalThis as { ogb?: { companion?: CompanionBridge } }).ogb?.companion ?? null;

/** The desktop app's own page for this computer: not a browser, a server's page, or client mode. Told by the preload's
 * `app.ownPage`, or the phone bridge only this page gets; the local-only edition does not expose that bridge. */
export const pageIsThisComputer = (): boolean => {
  if (typeof window === "undefined") return false;
  const ogb = window.ogb as { companion?: unknown; app?: { ownPage?: boolean } } | undefined;
  return Boolean(ogb?.companion || ogb?.app?.ownPage === true) && window.ogb?.remoteClient?.active !== true;
};
