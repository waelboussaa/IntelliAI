import { env } from "cloudflare:workers";
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { createAuth } from "../src/auth";
import { readConfig } from "../src/config";
import { buildOTPEmail } from "../src/email";
import worker from "../src/index";

async function call(path: string, options: { method?: string; body?: unknown; token?: string; headers?: Record<string, string> } = {}) {
  const headers = new Headers(options.headers);
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  const request = new Request(`https://accounts.getintelliai.com${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function mintOTP(email: string) {
  const ctx = createExecutionContext();
  const otp = await createAuth(env, ctx, readConfig(env), crypto.randomUUID()).api.createVerificationOTP({ body: { email, type: "sign-in" } });
  await waitOnExecutionContext(ctx);
  return otp;
}

async function signIn(email: string) {
  const response = await call("/api/auth/sign-in/email-otp", { method: "POST", body: { email, otp: await mintOTP(email) } });
  expect(response.status).toBe(200);
  const token = response.headers.get("set-auth-token");
  if (!token) throw new Error("no signed bearer token");
  return token;
}

describe("IntelliAI accounts", () => {
  it("answers health without configuration details", async () => {
    const response = await call("/healthz");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true, service: "intelliai-accounts" });
  });

  it("sends a code without saying whether the email already has an account, and stores only a hash", async () => {
    const response = await call("/api/auth/email-otp/send-verification-otp", { method: "POST", body: { email: "new@example.com", type: "sign-in" } });
    expect(response.status).toBe(200);
    const row = await env.DB.prepare("SELECT value FROM verification WHERE identifier = ?").bind("sign-in-otp-new@example.com").first<{ value: string }>();
    expect(row?.value).toBeTruthy();
    expect(row?.value).not.toMatch(/^\d{8}/);
  });

  it("sends one recipient at most three codes in a window, still answering success, and keys the limit by an HMAC", async () => {
    const send = () => call("/api/auth/email-otp/send-verification-otp", { method: "POST", body: { email: "Limit@Example.com", type: "sign-in" } });
    const stored = async () => (await env.DB.prepare("SELECT value FROM verification WHERE identifier = ?").bind("sign-in-otp-limit@example.com").first<{ value: string }>())?.value;
    for (let i = 0; i < 3; i++) {
      expect((await send()).status).toBe(200);
      expect(await stored()).toBeTruthy();
      await env.DB.prepare("DELETE FROM verification").run();
    }
    expect((await send()).status).toBe(200);
    expect(await stored()).toBeUndefined();
    const keys = await env.DB.prepare("SELECT recipient_key FROM otp_recipient_rate_limits").all<{ recipient_key: string }>();
    expect(keys.results.map((row) => row.recipient_key)).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/)]);
  });

  it("creates one account per email, returns it on /v1/me and records the reported app version and OS", async () => {
    const token = await signIn("ada@example.com");
    const me = await call("/v1/me", { token, headers: { "x-intelliai-version": "0.1.171", "x-intelliai-os": "win32 10.0.26300" } });
    expect(me.status).toBe(200);
    const body = await me.json<{ user: { email: string; createdAt: number } }>();
    expect(body.user.email).toBe("ada@example.com");
    expect(body.user.createdAt).toBeGreaterThan(0);
    const client = await env.DB.prepare("SELECT app_version, os FROM account_clients").first<{ app_version: string; os: string }>();
    expect(client).toEqual({ app_version: "0.1.171", os: "win32 10.0.26300" });

    await signIn("ada@example.com");
    const users = await env.DB.prepare('SELECT COUNT(*) AS n FROM "user"').first<{ n: number }>();
    expect(users?.n).toBe(1);
  });

  it("stores a reported field only when it is plain text", async () => {
    const token = await signIn("bob@example.com");
    await call("/v1/me", { token, headers: { "x-intelliai-version": "<script>", "x-intelliai-os": "a".repeat(200) } });
    const client = await env.DB.prepare("SELECT app_version, os FROM account_clients").first<{ app_version: string | null; os: string | null }>();
    expect(client?.app_version).toBeNull();
    expect(client?.os).toBe("a".repeat(64));
  });

  it("refuses /v1/me without a valid bearer and after sign-out", async () => {
    expect((await call("/v1/me")).status).toBe(401);
    const token = await signIn("cy@example.com");
    expect((await call("/api/auth/sign-out", { method: "POST", token, body: {} })).status).toBe(200);
    expect((await call("/v1/me", { token })).status).toBe(401);
  });

  it("rejects a wrong code with a stable error", async () => {
    await mintOTP("dee@example.com");
    const response = await call("/api/auth/sign-in/email-otp", { method: "POST", body: { email: "dee@example.com", otp: "00000000" } });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "invalid_otp" });
  });

  it("refuses browser origins that are not allowed", async () => {
    const response = await call("/v1/me", { headers: { origin: "https://evil.example" } });
    expect(response.status).toBe(403);
  });

  it("brands the sign-in email as IntelliAI", () => {
    const mail = buildOTPEmail("noreply@getintelliai.com", { email: "a@b.c", otp: "12345678", type: "sign-in" });
    expect(mail.subject).toBe("Your IntelliAI sign-in code");
    expect(mail.from).toEqual({ email: "noreply@getintelliai.com", name: "IntelliAI" });
    expect(mail.text).toContain("12345678");
  });
});
