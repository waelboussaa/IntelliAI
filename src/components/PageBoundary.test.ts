// @vitest-environment happy-dom
import { createElement, useEffect } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { errorDetails, PageBoundary } from "./PageBoundary";

function Broken() {
  useEffect(() => {
    throw new TypeError("desktop.shown is not a function");
  }, []);
  return createElement("p", null, "the page");
}

describe("PageBoundary", () => {
  afterEach(() => vi.restoreAllMocks());

  it("keeps the page up, with the error and a reload, when a part of it throws in an effect", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    flushSync(() => root.render(createElement(PageBoundary, null, createElement(Broken))));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.textContent).toContain("This page hit an error.");
    expect(host.textContent).toContain("desktop.shown is not a function");
    expect(host.querySelector("button")?.textContent).toBe("Reload");
    root.unmount();
    host.remove();
  });

  it("shows the page itself while nothing throws", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    flushSync(() => root.render(createElement(PageBoundary, null, createElement("p", null, "the page"))));
    expect(host.textContent).toBe("the page");
    root.unmount();
    host.remove();
  });

  it("logs the error with its component stack, and Copy details copies message, stack and component stack", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    flushSync(() => root.render(createElement(PageBoundary, null, createElement(Broken))));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const ours = logged.mock.calls.find(([first]) => first === "The page hit an error:");
    expect(ours?.[1]).toBeInstanceOf(TypeError);
    expect(String(ours?.[2])).toContain("Broken");
    (host.querySelector("[data-copy-error]") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const copied = String(writeText.mock.calls[0]![0]);
    expect(copied).toContain("desktop.shown is not a function");
    expect(copied).toContain("Component stack:");
    expect(copied).toContain("Broken");
    await vi.waitFor(() => expect(host.querySelector("[data-copy-error]")?.textContent).toBe("Copied"));
    root.unmount();
    host.remove();
    vi.unstubAllGlobals();
  });

  it("puts nothing but the error and the component stack in the details", () => {
    const error = new Error("boom");
    error.stack = "Error: boom\n    at Thing";
    expect(errorDetails(error, "\n    in Broken")).toBe("boom\n\nError: boom\n    at Thing\n\nComponent stack:\n    in Broken");
    expect(errorDetails(error, null)).toBe("boom\n\nError: boom\n    at Thing");
  });
});
