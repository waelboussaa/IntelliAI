// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

const repository = vi.hoisted(() => ({ open: false }));
vi.mock("@/lib/app-links", async (original) => {
  const actual = await original<typeof import("@/lib/app-links")>();
  return { ...actual, get REPOSITORY_PUBLIC() { return repository.open; } };
});
const { AboutDialog } = await import("./AboutDialog");
const { setLocale, t } = await import("@/lib/i18n");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
const onClose = vi.fn();
const frame = () => act(async () => { await new Promise((resolve) => requestAnimationFrame(() => resolve(null))); });
const button = (label: string) => [...host.querySelectorAll("button")].find((one) => one.textContent === label || one.getAttribute("aria-label") === label);
const click = async (label: string) => { await act(async () => { button(label)!.click(); }); };
const escape = async () => { await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); }); };
const shown = () => host.querySelector<HTMLElement>("[data-about-legal-text]");

beforeEach(async () => {
  setLocale("en"); onClose.mockReset();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => { root.render(createElement(AboutDialog, { open: true, onClose })); });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); setLocale("en"); });

describe("About's license texts", () => {
  it.each(["LICENSE", "NOTICE", "INTELLIAI.md"])("opens %s inside the app, word for word, left to right", async (file) => {
    await click(file);
    await vi.waitFor(() => expect(shown()).not.toBeNull());
    expect(shown()!.textContent).toBe(readFileSync(resolve(file), "utf8"));
    expect(shown()!.getAttribute("dir")).toBe("ltr");
    expect(host.querySelector("h2")!.textContent).toBe(file);
    expect(document.activeElement).toBe(button("Back"));
  });

  it("Back and Escape return to About, on the button that opened it; Escape there closes", async () => {
    await click("NOTICE"); await click("Back"); await frame();
    expect(document.activeElement).toBe(button("NOTICE"));
    await click("LICENSE"); await escape(); await frame();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button("LICENSE"));
    await escape();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each(["en", "fr", "ar", "aeb", "aeb-latn"])("has its words in %s", async (locale) => {
    const { loadLocale } = await import("@/lib/i18n");
    const { en, locales } = await import("@/locales");
    await act(async () => { await loadLocale(locale); });
    for (const key of ["about.legal.back", "about.legal.loading", "about.legal.failed", "about.taglinePrivate"] as const) {
      expect(locales[locale][key], key).toBeTruthy();
      if (locale !== "en") expect(t(key, { file: "LICENSE" }), key).not.toBe(en[key]);
    }
  });
});

describe("the repository in About", () => {
  it("is not linked, nor called open source, while it is private", () => {
    expect(button("GitHub")).toBeUndefined();
    expect(button("Releases")).toBeUndefined();
    expect(host.textContent).not.toMatch(/open.source/i);
    expect(host.textContent).toContain("Apache 2.0 licensed");
  });

  it("is linked, with its releases, once it is public", async () => {
    repository.open = true;
    onTestFinished(() => { repository.open = false; });
    await act(async () => { root.render(createElement(AboutDialog, { open: false, onClose })); });
    await act(async () => { root.render(createElement(AboutDialog, { open: true, onClose })); });
    expect(button("GitHub")).toBeDefined();
    expect(button("Releases")).toBeDefined();
    expect(host.textContent).toContain("open source");
  });
});
