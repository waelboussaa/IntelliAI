// Mirror of shared/edition.ts for the Electron main process, which loads plain .mjs.
// Keep both files identical in meaning; electron/edition.node-test.mjs checks the list.

/** True in every IntelliAI build. Code that reaches an upstream cloud service checks it first. */
export const LOCAL_ONLY = true;

/** Host suffixes an IntelliAI build never contacts (a host matches itself or any subdomain). */
export const BLOCKED_UPSTREAM_HOST_SUFFIXES = Object.freeze([
  "openmausbot.com",
  "mausbot.com",
  "mausbot.page",
  "mausbot.cloud",
  "mausbot.si",
  "milindsoni201.workers.dev",
  "omb-cloud-staging.fly.dev",
  "posthog.com",
]);

/** Whether a hostname belongs to a service the local-only build must not contact. */
export function isBlockedUpstreamHost(hostname) {
  if (!LOCAL_ONLY) return false;
  const host = String(hostname).toLowerCase().replace(/\.$/u, "");
  return BLOCKED_UPSTREAM_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

/** Whether a URL points at a blocked host. Unparsable input is not a URL, so it is not blocked here. */
export function isBlockedUpstreamUrl(url) {
  try {
    return isBlockedUpstreamHost(new URL(url).hostname);
  } catch {
    return false;
  }
}
