import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ManagedPolicySummary } from "@/state/config-status";

const edition = vi.hoisted(() => ({ localOnly: true, brand: "default" }));
vi.mock("../../shared/edition", async (original) => {
  const actual = await original<typeof import("../../shared/edition")>();
  return { ...actual, get LOCAL_ONLY() { return edition.localOnly; } };
});
vi.mock("@/lib/brand", () => ({ brandStatus: () => ({ source: edition.brand }) }));
const { modelgoOfferable } = await import("./modelgo-offer");

const policy = (extra: Partial<ManagedPolicySummary>): ManagedPolicySummary => ({
  organizationName: "Acme", version: 1, companyModelsOnly: false, allowedEngines: "all", mcp: { allowCustom: true, allowlist: [] },
  computers: { thisComputer: true, localVm: true, box: true, vps: true }, remoteAccess: true, ...extra,
});
const allowing = [undefined, null, policy({}), policy({ allowedEngines: ["modelgo"] }), policy({ team: true, allowedEngines: ["codex"] })];

afterEach(() => { edition.localOnly = true; edition.brand = "default"; });

it("the local-only edition never offers ModelGo, whatever the organization allows", () => {
  for (const one of allowing) expect(modelgoOfferable(one)).toBe(false);
});

describe("the full edition", () => {
  beforeEach(() => { edition.localOnly = false; });

  it("offers it unless an organization refuses it or the build is branded", () => {
    for (const one of allowing) expect(modelgoOfferable(one)).toBe(true);
    expect(modelgoOfferable(policy({ companyModelsOnly: true }))).toBe(false);
    expect(modelgoOfferable(policy({ allowedEngines: ["codex"] }))).toBe(false);
    edition.brand = "file";
    expect(modelgoOfferable(undefined)).toBe(false);
  });
});
