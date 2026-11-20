// @vitest-environment happy-dom
// The UI reading the desktop bridges of switched-off upstream services, fed what the local-only edition's IPC gate
// (electron/local-only.mjs) answers: the sidebar renders and says the phone link is unavailable, and Settings says
// nobody is signed in.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import { gateUpstreamIpc, UPSTREAM_IPC_ANSWERS } from "../../electron/local-only.mjs";
import { t } from "@/lib/i18n";
import { relayServesPairing } from "@/lib/phone-setup";
import { accountLine, useAccountSummary } from "./settings/account-summary";
import { SidebarPhoneButton } from "./SidebarPhoneButton";

type Handler = (event: unknown, ...args: unknown[]) => unknown;
const handlers = new Map<string, Handler>();
const ipcMain = gateUpstreamIpc({ handle: (channel: string, handler: Handler) => { handlers.set(channel, handler); }, on: () => {} }, { localOnly: true });
// The real handlers would reach upstream: none of them may run.
for (const channel of Object.keys(UPSTREAM_IPC_ANSWERS)) ipcMain.handle(channel, () => { throw new Error(`${channel} ran its upstream handler`); });
const invoke = (channel: string, ...args: unknown[]) => Promise.resolve().then(() => handlers.get(channel)!({}, ...args));

let container: HTMLDivElement, root: Root;
beforeEach(() => {
  (window as unknown as { ogb: unknown }).ogb = {
    companion: { state: () => invoke("companion:state"), start: () => invoke("companion:start"), stop: () => invoke("companion:stop") },
    companionAccount: { state: () => invoke("companion-account:state") },
    cloudAccount: { state: () => invoke("cloud-account:state"), onState: () => () => {} },
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  delete (window as unknown as { ogb?: unknown }).ogb;
});

const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); }); };

it("renders the sidebar's phone button, which says the phone link is unavailable", async () => {
  await act(async () => { root.render(createElement(SidebarPhoneButton, { density: "comfortable", onOpen: () => {} })); });
  await settle();
  const button = container.querySelector("[aria-label]");
  expect(button?.getAttribute("aria-label")).toBe(t("sidebar.phone.unavailable"));
});

it("shows Settings' account line as not signed in", async () => {
  function Line() {
    const summary = useAccountSummary();
    return createElement("p", null, accountLine(summary, { browser: false, place: "", openSource: false }));
  }
  await act(async () => { root.render(createElement(Line)); });
  await settle();
  expect(container.textContent).toBe(t("settings.account.notSignedIn"));
});

it("never offers the relay for pairing", async () => {
  const account = await invoke("companion-account:state");
  const companion = await invoke("companion:state");
  expect(relayServesPairing(account as never, companion as never)).toBe(false);
});
