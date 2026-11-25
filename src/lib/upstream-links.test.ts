import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as links from "./app-links";
import { PREVIEW_STREAM_SANDBOX_STEPS_URL } from "./browser-stream-client";
import { PRODUCT_HUNT_URL } from "./notices";
import { CUSTOM_DOMAIN_GUIDE_URL } from "@/components/CustomDomainSettings";
import { DESKTOP_DOWNLOAD_URL } from "../../shared/computer-ask";
import { isBlockedUpstreamUrl } from "../../shared/edition";

const ROOT = new URL("../../", import.meta.url);
const OUR_REPOSITORY = /https:\/\/github\.com\/(?:waelboussaa|\$\{INTELLIAI_REPOSITORY\})[^\s"'`]*/gi;

describe("links the app opens", () => {
  it("go to the help page, never to GitHub or an upstream host", () => {
    expect(links.HELP_PAGE_URL).toBe("https://getintelliai.com/help/");
    for (const url of [links.DOCS_URL, links.HELP_CENTER_URL, links.APPROVAL_LEVELS_URL, links.PASSKEY_HELP_URL, links.PRICING_URL, links.TEAM_PLANS_URL,
      links.CLOUD_PLAN_URL, PREVIEW_STREAM_SANDBOX_STEPS_URL, PRODUCT_HUNT_URL, CUSTOM_DOMAIN_GUIDE_URL, DESKTOP_DOWNLOAD_URL]) {
      expect(url).toBe(links.HELP_PAGE_URL);
      expect(isBlockedUpstreamUrl(url), url).toBe(false);
    }
  });

  it("send feedback as an email draft", () => {
    expect(links.FEEDBACK_URL).toBe("mailto:wael@intelliaihq.com");
  });

  it("reach the repository only behind REPOSITORY_PUBLIC, which is off", () => {
    expect(links.REPOSITORY_PUBLIC).toBe(false);
    expect([links.APP_REPOSITORY, links.RELEASES_URL]).toEqual(["https://github.com/waelboussaa/IntelliAI", "https://github.com/waelboussaa/IntelliAI/releases"]);
  });

  it("name our repository nowhere else in src/, server/, shared/ and the phone protocol", () => {
    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "src", "server", "shared", "packages/phone-protocol/src"], { cwd: ROOT, encoding: "utf8" })
      .split("\n").filter((file) => /\.(?:ts|tsx|mjs|cjs|json|html)$/.test(file) && !file.includes(".test."));
    const found = files.flatMap((file) => (readFileSync(new URL(file, ROOT), "utf8").match(OUR_REPOSITORY) ?? []).map((url) => `${file} ${url}`));
    expect(found).toEqual([
      // The pinned, sha256-checked Windows browser engine download: not a link shown to anyone.
      "server/browser-engine-release.ts https://github.com/waelboussaa/IntelliAI/releases/download/browser-engine-v0.36.0-omb.2/agent-browser-win32-x64-0.36.0-omb.2.exe",
      "server/model-manifest/manifest.ts https://github.com/${INTELLIAI_REPOSITORY}/releases/latest/download/model-manifest.json",
      "src/lib/app-links.ts https://github.com/waelboussaa/IntelliAI",
    ]);
  });
});
