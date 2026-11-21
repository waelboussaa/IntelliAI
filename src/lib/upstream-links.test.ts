import { describe, expect, it } from "vitest";
import * as links from "./app-links";
import { DESKTOP_DOWNLOAD_URL } from "../../shared/computer-ask";
import { isBlockedUpstreamUrl } from "../../shared/edition";

describe("links the app opens", () => {
  it("go to IntelliAI's own GitHub, never an upstream host", () => {
    for (const url of [links.APP_REPOSITORY, links.DOCS_URL, links.HELP_CENTER_URL, links.APPROVAL_LEVELS_URL, links.PASSKEY_HELP_URL, links.FEEDBACK_URL,
      links.RELEASES_URL, links.LICENSE_URL, links.NOTICE_URL, DESKTOP_DOWNLOAD_URL]) {
      expect(url, url).toMatch(/^https:\/\/github\.com\/waelboussaa\/IntelliAI(?:\/|$)/);
      expect(isBlockedUpstreamUrl(url), url).toBe(false);
    }
  });
});
