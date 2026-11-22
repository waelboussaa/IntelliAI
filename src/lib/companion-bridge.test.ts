// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";

import { pageIsThisComputer } from "./companion-bridge";

const page = (ogb: unknown) => { (window as { ogb?: unknown }).ogb = ogb; };
afterEach(() => { delete (window as { ogb?: unknown }).ogb; });

describe("this computer's own page", () => {
  it("is told by the preload's app.ownPage, also in the local-only edition, which exposes no phone bridge", () => {
    page({ app: { version: "1", ownPage: true } });
    expect(pageIsThisComputer()).toBe(true);
  });

  it("is told by the phone bridge in the full edition", () => {
    page({ companion: {} });
    expect(pageIsThisComputer()).toBe(true);
  });

  it("is not a server's page, a browser, or this computer showing another one", () => {
    page({ app: { version: "1", ownPage: false } });
    expect(pageIsThisComputer()).toBe(false);
    page(undefined);
    expect(pageIsThisComputer()).toBe(false);
    page({ app: { version: "1", ownPage: true }, remoteClient: { active: true } });
    expect(pageIsThisComputer()).toBe(false);
  });
});
