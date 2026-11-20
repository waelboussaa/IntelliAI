// IntelliAI edition: a local-only build. The upstream OpenMausBot cloud services (cloud account and
// computers, accounts and relay for phone pairing, published pages, the managed connected-apps
// broker, the organisation portal, pricing) and analytics are switched off: their UI is hidden and
// no request reaches their hosts. electron/edition.mjs mirrors this file for the Electron main
// process; electron/edition.node-test.mjs fails if the two drift apart.

/** True in every IntelliAI build. Code that reaches an upstream cloud service checks it first. */
export const LOCAL_ONLY = true;

/** The GitHub repository IntelliAI publishes its releases and its own feeds from (electron-builder.yml `publish`). */
export const INTELLIAI_REPOSITORY = "waelboussaa/IntelliAI";
/** Raw files on IntelliAI's main branch. Until the repository is public they answer 404, which every reader takes
 * quietly as "nothing published yet" and keeps its bundled copy. */
export const INTELLIAI_RAW_MAIN = `https://raw.githubusercontent.com/${INTELLIAI_REPOSITORY}/main`;

/** Host suffixes an IntelliAI build never contacts (a host matches itself or any subdomain). */
export const BLOCKED_UPSTREAM_HOST_SUFFIXES = [
  "openmausbot.com",
  "mausbot.com",
  "mausbot.page",
  "mausbot.cloud",
  "mausbot.si",
  "milindsoni201.workers.dev",
  "omb-cloud-staging.fly.dev",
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

/** The upstream services the local-only edition switches off, as GET /api/config names them. */
export const UPSTREAM_FEATURES = [
  "cloudAccount", "cloudPlans", "phoneLink", "managedConnectedApps", "publishedPages", "organization", "teamLibrary", "bugReports",
] as const;
export type UpstreamFeature = (typeof UPSTREAM_FEATURES)[number];

/** GET /api/config field `localOnly` (also in every `config` broadcast): the UI hides each feature in `unavailable`. */
export interface LocalOnlyStatus {
  enabled: boolean;
  unavailable: UpstreamFeature[];
}

export function localOnlyStatus(): LocalOnlyStatus {
  return { enabled: LOCAL_ONLY, unavailable: LOCAL_ONLY ? [...UPSTREAM_FEATURES] : [] };
}
