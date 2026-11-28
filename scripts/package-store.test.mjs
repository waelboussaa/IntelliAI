import { describe, expect, it } from "vitest";

import { storeIdentityArgs } from "./package-store.mjs";

const identity = { STORE_IDENTITY_NAME: "12345Wael.IntelliAI", STORE_PUBLISHER: "CN=1A2B3C4D-0000-1111-2222-333344445555", STORE_PUBLISHER_DISPLAY_NAME: "Wael" };

describe("the Store package identity", () => {
  it("passes Partner Center's three values to electron-builder", () => {
    expect(storeIdentityArgs(identity)).toEqual([
      "-c.appx.identityName=12345Wael.IntelliAI",
      "-c.appx.publisher=CN=1A2B3C4D-0000-1111-2222-333344445555",
      "-c.appx.publisherDisplayName=Wael",
    ]);
  });

  it("names every missing value instead of building a package the Store would reject", () => {
    expect(() => storeIdentityArgs({ STORE_PUBLISHER: "CN=x" })).toThrow(/STORE_IDENTITY_NAME, STORE_PUBLISHER_DISPLAY_NAME/);
  });

  it("refuses a publisher that is not the CN= value", () => {
    expect(() => storeIdentityArgs({ ...identity, STORE_PUBLISHER: "Wael" })).toThrow(/CN=/);
  });
});
