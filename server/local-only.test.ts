import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ANNOUNCEMENT_IMAGE_PREFIX, ANNOUNCEMENTS_URL } from "../shared/announcements.ts";
import { INTELLIAI_REPOSITORY, LOCAL_ONLY, localOnlyStatus, UPSTREAM_FEATURES } from "../shared/edition.ts";
import { AnnouncementStore } from "./announcements/feed.ts";
import { askReportStatus, bugReportEndpoint, LOCAL_ONLY_REPORT_REFUSAL, sendDevsReport } from "./devs-report-send.ts";
import type { DevsReportPayload } from "./devs-report.ts";
import { DEVS_REPORT_PATH, DEVS_TOOL_DEFINITIONS, DEVS_TOOL_NAMES } from "./drivers/agents-devs-tools.ts";
import { CLOCK_REFERENCE_ORIGIN } from "./headless/host-doctor.ts";
import { createDevsReports, DEVS_REPORTS_FILE, DEVS_REPORTS_OFF, type DevsReportsDeps } from "./host/devs-reports.ts";
import { MODEL_MANIFEST_URL, ModelManifestStore } from "./model-manifest/manifest.ts";
import { pagesNotOffered } from "./pages/access.ts";
import { fetchTeamCatalog, fetchLibraryTeam, libraryTeamRoles } from "./team-library.ts";
import { LATEST_RELEASE_URL, STABLE_CHANNEL_URL } from "./update-check.ts";

const dirs: string[] = [];
const tempDir = () => { const dir = mkdtempSync(join(tmpdir(), "intelliai-local-only-")); dirs.push(dir); return dir; };
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const neverFetch = () => vi.fn<typeof fetch>(async () => { throw new Error("no request may be made"); });

describe("the local-only edition", () => {
  it("is on, and GET /api/config's localOnly names every switched-off upstream feature", () => {
    expect(LOCAL_ONLY).toBe(true);
    expect(localOnlyStatus()).toEqual({ enabled: true, unavailable: [...UPSTREAM_FEATURES] });
    expect(UPSTREAM_FEATURES).toEqual(["cloudAccount", "cloudPlans", "phoneLink", "managedConnectedApps", "publishedPages", "organization", "teamLibrary", "bugReports"]);
  });

  it("checks for updates, the model list and announcements on IntelliAI's own repository only", () => {
    expect(INTELLIAI_REPOSITORY).toBe("waelboussaa/IntelliAI");
    expect(LATEST_RELEASE_URL).toBe("https://api.github.com/repos/waelboussaa/IntelliAI/releases/latest");
    expect(STABLE_CHANNEL_URL).toBe("https://raw.githubusercontent.com/waelboussaa/IntelliAI/channels/stable.json");
    expect(MODEL_MANIFEST_URL).toBe("https://raw.githubusercontent.com/waelboussaa/IntelliAI/main/server/model-manifest/model-manifest.json");
    expect(ANNOUNCEMENTS_URL).toBe("https://raw.githubusercontent.com/waelboussaa/IntelliAI/main/announcements/announcements.json");
    expect(ANNOUNCEMENT_IMAGE_PREFIX).toBe("https://raw.githubusercontent.com/waelboussaa/IntelliAI/main/announcements/");
    for (const url of [LATEST_RELEASE_URL, STABLE_CHANNEL_URL, MODEL_MANIFEST_URL, ANNOUNCEMENTS_URL]) expect(url).not.toMatch(/milind-soni|OpenMausBot/i);
    expect(CLOCK_REFERENCE_ORIGIN).toBe("https://api.github.com");
  });

  it("keeps the bundled model list and announcements, and logs nothing, while IntelliAI's files answer 404", async () => {
    const log = vi.fn();
    const notFound = vi.fn<typeof fetch>(async () => new Response("404: Not Found", { status: 404 }));
    const manifest = new ModelManifestStore({ dataDir: tempDir(), env: {}, fetch: notFound, log });
    const before = manifest.current();
    expect(await manifest.refresh({ force: true })).toEqual(before);
    const feed = new AnnouncementStore({ dataDir: tempDir(), env: {}, fetch: notFound, log });
    await feed.refresh({ force: true });
    expect(notFound.mock.calls.map(([url]) => String(url))).toEqual([MODEL_MANIFEST_URL, ANNOUNCEMENTS_URL]);
    expect(log).not.toHaveBeenCalled();
    const failing = vi.fn<typeof fetch>(async () => new Response("", { status: 500 }));
    await new ModelManifestStore({ dataDir: tempDir(), env: {}, fetch: failing, log }).refresh({ force: true });
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("offers no ready-made team library and fetches nothing for it", async () => {
    const fetcher = neverFetch();
    await expect(fetchTeamCatalog(fetcher)).rejects.toMatchObject({ status: 503, localOnly: true });
    await expect(fetchLibraryTeam("sales-desk", fetcher)).rejects.toMatchObject({ localOnly: true });
    expect(await libraryTeamRoles(fetcher)).toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("says publishing pages isn't offered, instead of asking to sign in to an upstream account", () => {
    expect(pagesNotOffered(null)).toBe(true);
  });
});

describe("@devs bug reports in the local-only edition", () => {
  const payload = { message: "it broke" } as unknown as DevsReportPayload;

  it("never sends a report or asks about one at the upstream endpoint", async () => {
    const fetcher = neverFetch();
    const endpoint = bugReportEndpoint({});
    expect(new URL(endpoint).hostname).toBe("cloud.openmausbot.com");
    expect(await sendDevsReport(endpoint, payload, fetcher)).toEqual({ ok: false, retry: false, why: "refused", detail: LOCAL_ONLY_REPORT_REFUSAL });
    expect(await askReportStatus(new URL("/api/bug-reports/status", endpoint).href, { installId: "i", ids: ["a"] }, null, fetcher)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not listen, queue, save, retry or send when switched off, and report_bug answers unavailable", async () => {
    const dataDir = tempDir();
    const send = vi.fn(), askStatus = vi.fn(), tell = vi.fn();
    const store = new Proxy({}, { get: () => { throw new Error("a switched-off @devs never reads the store"); } });
    const reports = createDevsReports({ enabled: false, dataDir, store, send, askStatus, tell } as unknown as DevsReportsDeps);
    reports.tick();
    expect(reports.note("thread", true)).toBe("");
    await reports.idle();
    const json = vi.fn();
    await reports.internal({ method: "POST", path: DEVS_REPORT_PATH, res: {} as never, json, botId: "b", threadId: "t", readBody: async () => ({ went_wrong: "x" }) });
    expect(json).toHaveBeenCalledWith({}, 503, { error: DEVS_REPORTS_OFF, localOnly: true });
    reports.stop();
    expect(send).not.toHaveBeenCalled();
    expect(askStatus).not.toHaveBeenCalled();
    expect(tell).not.toHaveBeenCalled();
    expect(existsSync(join(dataDir, DEVS_REPORTS_FILE))).toBe(false);
  });

  it("gives bots no report_bug tool", () => {
    expect(DEVS_TOOL_DEFINITIONS).toEqual([]);
    expect(DEVS_TOOL_NAMES.size).toBe(0);
  });
});
