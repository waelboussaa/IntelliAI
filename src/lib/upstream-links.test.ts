import { describe, expect, it } from "vitest";
import * as links from "./app-links";
import { DESKTOP_DOWNLOAD_URL } from "../../shared/computer-ask";
import { isBlockedUpstreamUrl } from "../../shared/edition";

describe("links the app opens", () => {
  it("go to IntelliAI's own GitHub, never an upstream host", () => {
    for (const url of [links.APP_REPOSITORY, links.DOCS_URL, links.HELP_CENTER_URL, links.APPROVAL_LEVELS_URL, links.PASSKEY_HELP_URL, links.FEEDBACK_URL,
      links.RELEASES_URL, links.LICENSE_URL, links.NOTICE_URL, links.INTELLIAI_NOTES_URL, links.PRICING_URL, links.TEAM_PLANS_URL, links.CLOUD_PLAN_URL,
      DESKTOP_DOWNLOAD_URL]) {
      expect(url, url).toMatch(/^https:\/\/github\.com\/waelboussaa\/IntelliAI(?:\/|#readme$|$)/);
      expect(isBlockedUpstreamUrl(url), url).toBe(false);
    }
  });

  it("send every help, docs and Learn more link to the README: no docs site ships with the app", () => {
    for (const url of [links.DOCS_URL, links.HELP_CENTER_URL, links.APPROVAL_LEVELS_URL, links.PASSKEY_HELP_URL]) expect(url).toBe(links.README_URL);
    expect(links.README_URL).toBe("https://github.com/waelboussaa/IntelliAI#readme");
  });
});
