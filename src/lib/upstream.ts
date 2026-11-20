import { LOCAL_ONLY, type LocalOnlyStatus, type UpstreamFeature } from "../../shared/edition";

/** Whether an upstream OpenMausBot service is switched off: always in the IntelliAI local-only edition, otherwise when the
 * server's config says so (`localOnly`, GET /api/config). The UI hides every way into it. */
export function upstreamOff(feature: UpstreamFeature, config?: { localOnly?: LocalOnlyStatus } | null): boolean {
  return LOCAL_ONLY || config?.localOnly?.unavailable.includes(feature) === true;
}
