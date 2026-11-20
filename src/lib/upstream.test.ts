import { describe, expect, it } from "vitest";
import { visiblePages, type SettingsContext } from "@/components/settings/settings-index";
import { initialState, reducer } from "@/state/store";
import { UPSTREAM_FEATURES } from "../../shared/edition";
import { introChips, setupSteps } from "./default-bot";
import { upstreamOff } from "./upstream";

const LOCAL: SettingsContext = {
  desktop: true, here: true, home: true, cloud: false, team: false, client: false, admin: true, places: false, plan: false,
  organization: false, environments: true, installations: false, skills: true, advanced: true,
};

describe("the local-only edition", () => {
  it("switches every upstream service off, whatever a server says", () => {
    for (const feature of UPSTREAM_FEATURES) {
      expect(upstreamOff(feature), feature).toBe(true);
      expect(upstreamOff(feature, { localOnly: { enabled: false, unavailable: [] } }), feature).toBe(true);
    }
  });

  it("has no Phone & devices page in Settings", () => {
    expect(visiblePages(LOCAL).map((page) => page.id)).not.toContain("phone");
    expect(visiblePages(LOCAL).map((page) => page.id)).toContain("ai");
  });

  it("offers no phone pairing and no Cloud among the first steps", () => {
    const fresh = { aiReady: false, ownBots: 0, onCloud: false, team: false, remote: false };
    expect(setupSteps(fresh)).toEqual(["ai", "bots", "apps"]);
    expect(introChips(fresh)).toEqual(["ai", "apps"]);
  });

  it("never opens Add a Cloud, from any button", () => {
    const state = reducer(initialState, { type: "openCloudAdd", source: "app_menu" });
    expect(state.cloudAdd ?? null).toBeNull();
  });
});
