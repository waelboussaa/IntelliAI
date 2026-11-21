// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AppState, Bot, InstanceInfo, Message } from "@/state/store";

vi.mock("./DesktopCapabilities", async (importOriginal) => ({
  ...await importOriginal<typeof import("./DesktopCapabilities")>(),
  useDesktopCapabilities: () => ({ capabilities: { dictation: { available: false }, host: { packaged: true, platform: "other" }, localComputer: { available: false } }, ready: true }),
}));
vi.mock("@/lib/cloud-guest", () => ({ useCanWriteIn: () => true, useReactor: () => "user" }));
vi.mock("./ModelPicker", () => ({ ModelPicker: () => null }));

const { ChatView } = await import("./ChatView");
const { BotEditorStore, initialState } = await import("@/state/store");
const { loadLocale, setLocale, t } = await import("@/lib/i18n");

const now = Date.now();
const messages: Message[] = [
  { id: "m1", parentId: null, role: "user", kind: "text", text: "Draft the weekly update.", at: now - 60_000 },
  { id: "m2", parentId: "m1", role: "bot", kind: "text", text: "Here is the draft.", at: now - 30_000, turnId: "t1", turnTerminal: true },
];
const pepper: Bot = {
  id: "pepper", threadId: "main", name: "Pepper", title: "", description: "", color: "green",
  notifications: true, unread: false, busy: false, messages, activeLeafId: "m2", modelSelection: { instanceId: "test", model: "m" },
  tasks: [{ threadId: "main", title: "Chat", createdAt: 1, busy: false, activity: "idle", modelSelection: { instanceId: "test", model: "m" }, approvalMode: "ask" }],
};

let root: Root;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeAll(() => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  localStorage.setItem("omb-advanced-mode", "1");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterAll(() => {
  root.unmount();
  localStorage.removeItem("omb-advanced-mode");
  setLocale("en");
  vi.unstubAllGlobals();
});

describe("a language switch while a chat is open", () => {
  it("draws the chat again in the new language, with nothing left from the old one, without a new draw from its parent", async () => {
    setLocale("en");
    const state: AppState = {
      ...initialState, connected: true, selectedId: "pepper", bots: [pepper],
      instances: [{ instanceId: "test", driverKind: "codex", displayName: "Test", snapshot: { state: "available" } } as InstanceInfo],
    };
    const value = { state, dispatch: vi.fn(), flushBotPatches: async () => null, refreshInstances: async () => {}, refreshModels: async () => {} };
    flushSync(() => root.render(createElement(BotEditorStore, { value, children: createElement(ChatView, { bot: pepper }) })));
    await settle();
    const english = [t("chat.automation.activity"), t("chat.day.today"), t("composer.placeholder.bot", { name: "Pepper" })];
    const page = () => `${document.body.textContent} ${[...document.querySelectorAll("[placeholder],[aria-label],[title]")]
      .map((node) => ["placeholder", "aria-label", "title"].map((name) => node.getAttribute(name) ?? "").join(" ")).join(" ")}`;
    for (const text of english) expect(page()).toContain(text);
    expect(document.querySelector("textarea")?.getAttribute("dir")).toBe("ltr");

    await loadLocale("ar");
    await settle();

    const arabic = [t("chat.automation.activity"), t("chat.day.today"), t("composer.placeholder.bot", { name: "Pepper" })];
    expect(arabic).not.toEqual(english);
    for (const text of arabic) expect(page()).toContain(text);
    for (const text of english) expect(page()).not.toContain(text);
    expect(document.querySelector("textarea")?.getAttribute("placeholder")).toBe(arabic[2]);
    // An empty field starts on the page's side: dir="auto" would read it as left to right.
    expect(document.querySelector("textarea")?.getAttribute("dir")).toBe("rtl");

    // Then Arabizi: a Latin page, with no Arabic left from the switch before (its chain is French, then English).
    await loadLocale("aeb-latn");
    await settle();
    expect(page()).not.toMatch(/[؀-ۿ]/);
    expect(document.querySelector("textarea")?.getAttribute("placeholder")).toBe(t("composer.placeholder.bot", { name: "Pepper" }));
    expect(document.querySelector("textarea")?.getAttribute("dir")).toBe("ltr");
  });
});
