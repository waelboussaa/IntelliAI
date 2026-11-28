// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { accountErrorText, IntelliAIAccountCard, type IntelliAIAccountBridge, type IntelliAIAccountState } from "./IntelliAIAccountCard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  setLocale("en");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function bridge(initial: IntelliAIAccountState, overrides: Partial<IntelliAIAccountBridge> = {}): IntelliAIAccountBridge {
  return {
    state: vi.fn(async () => initial),
    refresh: vi.fn(async () => initial),
    requestCode: vi.fn(async () => ({})),
    verifyCode: vi.fn(async (email: string) => ({ status: "signed-in" as const, email, since: 1 })),
    signOut: vi.fn(async () => ({ status: "signed-out" as const })),
    ...overrides,
  };
}

async function render(accounts: IntelliAIAccountBridge) {
  await act(async () => root.render(createElement(IntelliAIAccountCard, { bridge: accounts })));
}

const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === text)!;
async function type(value: string) {
  const input = host.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("IntelliAIAccountCard", () => {
  it("shows nothing when the app has no accounts server", async () => {
    await render(bridge({ status: "unavailable" }));
    expect(host.textContent).toBe("");
  });

  it("signs in with an emailed code, then shows the account", async () => {
    const accounts = bridge({ status: "signed-out" });
    await render(accounts);
    expect(host.textContent).toContain("Optional. IntelliAI works the same without an account.");
    await act(async () => button("Sign in").click());
    await type("ada@example.com");
    await act(async () => button("Send code").click());
    expect(accounts.requestCode).toHaveBeenCalledWith("ada@example.com");
    expect(host.textContent).toContain("ada@example.com");
    await type("1234 5678");
    await act(async () => button("Sign in").click());
    expect(accounts.verifyCode).toHaveBeenCalledWith("ada@example.com", "12345678");
    expect(host.textContent).toContain("Signed in");
    expect(button("Sign out")).toBeTruthy();
  });

  it("explains a wrong code and stays on the code step", async () => {
    const accounts = bridge({ status: "signed-out" }, { verifyCode: vi.fn(async () => { throw new Error("Error invoking remote method 'intelliai-account:verify-code': ControlPlaneError: invalid_otp"); }) });
    await render(accounts);
    await act(async () => button("Sign in").click());
    await type("ada@example.com");
    await act(async () => button("Send code").click());
    await type("00000000");
    await act(async () => button("Sign in").click());
    expect(host.querySelector("[role=alert]")?.textContent).toBe("That code isn't right. Check it and try again.");
  });

  it("signs out", async () => {
    const accounts = bridge({ status: "signed-in", email: "ada@example.com", since: 1 });
    await render(accounts);
    await act(async () => button("Sign out").click());
    expect(accounts.signOut).toHaveBeenCalled();
    expect(host.textContent).toContain("Not signed in");
  });

  it("maps unknown failures to a plain message", () => {
    expect(accountErrorText(new Error("boom"))).toBe("Sign-in didn't work. Try again in a moment.");
  });
});
