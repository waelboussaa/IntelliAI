import { describe, expect, it, vi } from "vitest";

import { createIntelliAIAccount, installIntelliAIAccountIpc, intelliaiAccountsURL, INTELLIAI_ACCOUNTS_URL } from "./intelliai-account.mjs";

const TOKEN = "signed-bearer-token-with-enough-length";

function server({ meStatus = 200 } = {}) {
  const calls = [];
  const fetchImpl = vi.fn(async (url, init) => {
    const path = new URL(url).pathname;
    calls.push({ path, headers: Object.fromEntries(new Headers(init.headers)), body: init.body ? JSON.parse(init.body) : undefined });
    const reply = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
    if (path === "/api/auth/email-otp/send-verification-otp") return reply(200, { success: true });
    if (path === "/api/auth/sign-in/email-otp") return reply(200, { token: "raw", user: { id: "u1", email: "ada@example.com" } }, { "set-auth-token": TOKEN });
    if (path === "/v1/me") return meStatus === 200 ? reply(200, { user: { id: "u1", email: "ada@example.com" } }) : reply(meStatus, { error: "unauthorized" });
    if (path === "/api/auth/sign-out") return reply(200, { success: true });
    return reply(404, { error: "not_found" });
  });
  return { calls, fetchImpl };
}

function account(options = {}, credentials = {}) {
  let document = credentials;
  const { calls, fetchImpl } = server(options);
  const service = createIntelliAIAccount({
    baseURL: "https://accounts.getintelliai.com",
    readCredentials: () => document,
    updateCredentials: async (derive) => { document = derive(document); },
    appVersion: "0.1.171",
    os: "win32 10.0.26300",
    fetchImpl,
  });
  return { service, calls, document: () => document };
}

describe("the optional IntelliAI account", () => {
  it("is signed out until a code is verified, then keeps the token in the secure document only", async () => {
    const { service, calls, document } = account();
    expect(service.state()).toEqual({ status: "signed-out" });
    await service.requestCode("Ada@Example.com");
    expect(calls[0].body).toEqual({ email: "ada@example.com", type: "sign-in" });
    const state = await service.verifyCode("ada@example.com", "1234-5678");
    expect(state).toMatchObject({ status: "signed-in", email: "ada@example.com" });
    expect(JSON.stringify(state)).not.toContain(TOKEN);
    expect(document().intelliaiAccount.token).toBe(TOKEN);
  });

  it("reports the app version and OS when it checks the session", async () => {
    const { service, calls } = account();
    await service.verifyCode("ada@example.com", "12345678");
    const me = calls.find((call) => call.path === "/v1/me");
    expect(me.headers["x-intelliai-version"]).toBe("0.1.171");
    expect(me.headers["x-intelliai-os"]).toBe("win32 10.0.26300");
    expect(me.headers.authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("forgets a session the server no longer accepts", async () => {
    const { service, document } = account({ meStatus: 401 }, { intelliaiAccount: { token: TOKEN, email: "ada@example.com" } });
    expect(await service.refresh()).toEqual({ status: "signed-out" });
    expect(document().intelliaiAccount).toBeUndefined();
  });

  it("keeps the session when the server is only unreachable", async () => {
    const { service } = account({ meStatus: 503 }, { intelliaiAccount: { token: TOKEN, email: "ada@example.com" } });
    expect((await service.refresh()).status).toBe("signed-in");
  });

  it("signs out on the server and removes the session, keeping other credentials", async () => {
    const { service, calls, document } = account({}, { intelliaiAccount: { token: TOKEN, email: "ada@example.com" }, composioApiKey: "keep" });
    expect(await service.signOut()).toEqual({ status: "signed-out" });
    expect(calls.at(-1)).toMatchObject({ path: "/api/auth/sign-out", body: {} });
    expect(calls.at(-1).headers["content-type"]).toBe("application/json");
    expect(document()).toEqual({ composioApiKey: "keep" });
  });

  it("turns sign-in off without an address, and accepts only https or loopback http", () => {
    const off = createIntelliAIAccount({ baseURL: "", readCredentials: () => ({}), updateCredentials: async () => {} });
    expect(off.state()).toEqual({ status: "unavailable" });
    expect(intelliaiAccountsURL({})).toBe(INTELLIAI_ACCOUNTS_URL);
    expect(intelliaiAccountsURL({ INTELLIAI_ACCOUNTS_URL: "http://127.0.0.1:8787" })).toBe("http://127.0.0.1:8787");
    expect(intelliaiAccountsURL({ INTELLIAI_ACCOUNTS_URL: "http://accounts.example.com" })).toBe("");
  });

  it("answers its IPC channels, and only the main window may request a code, verify or sign out", async () => {
    const handlers = new Map();
    const ipcMain = { handle: (channel, handler) => handlers.set(channel, handler) };
    const requireMainWindowSender = vi.fn((event) => { if (!event.main) throw new Error("not the main window"); });
    installIntelliAIAccountIpc(ipcMain, requireMainWindowSender, { readCredentials: () => ({}), updateCredentials: async () => {}, appVersion: "0.1.171", os: "win32" });
    expect([...handlers.keys()]).toEqual(["intelliai-account:state", "intelliai-account:refresh", "intelliai-account:request-code", "intelliai-account:verify-code", "intelliai-account:sign-out"]);
    expect(handlers.get("intelliai-account:state")({})).toEqual({ status: "signed-out" });
    for (const channel of ["intelliai-account:request-code", "intelliai-account:verify-code", "intelliai-account:sign-out"]) {
      expect(() => handlers.get(channel)({ main: false }, "ada@example.com", "12345678")).toThrow("not the main window");
    }
    expect(await handlers.get("intelliai-account:sign-out")({ main: true })).toEqual({ status: "signed-out" });
  });
});
