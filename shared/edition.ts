// IntelliAI edition: a local-only build. The upstream OpenMausBot cloud services (cloud account and
// computers, accounts and relay for phone pairing, published pages, the managed connected-apps
// broker, the organisation portal, pricing) and analytics are switched off: their UI is hidden and
// no request reaches their hosts. electron/edition.mjs mirrors this file for the Electron main
// process; electron/edition.node-test.mjs fails if the two drift apart.

/** True in every IntelliAI build. Code that reaches an upstream cloud service checks it first. */
export const LOCAL_ONLY = true;

/** Host suffixes an IntelliAI build never contacts (a host matches itself or any subdomain). */
export const BLOCKED_UPSTREAM_HOST_SUFFIXES = [
  "openmausbot.com",
  "mausbot.com",
  "mausbot.page",
  "mausbot.cloud",
  "mausbot.si",
  "milindsoni201.workers.dev",
  "posthog.com",
] as const;

/** Whether a hostname belongs to a service the local-only build must not contact. */
export function isBlockedUpstreamHost(hostname: string): boolean {
  if (!LOCAL_ONLY) return false;
  const host = hostname.toLowerCase().replace(/\.$/u, "");
  return BLOCKED_UPSTREAM_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

/** Whether a URL points at a blocked host. Unparsable input is not a URL, so it is not blocked here. */
export function isBlockedUpstreamUrl(url: string | URL): boolean {
  try {
    return isBlockedUpstreamHost(new URL(url).hostname);
  } catch {
    return false;
  }
}
