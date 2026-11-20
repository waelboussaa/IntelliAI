import assert from "node:assert/strict";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { once } from "node:events";
import tls from "node:tls";
import { test } from "node:test";

import { installUpstreamGuard, isBlockedRequestTarget, requestHost, UPSTREAM_BLOCKED_CODE } from "./upstream-guard.mjs";

const lines = [];
const seen = [];
const target = { fetch: async (input) => { seen.push(String(input?.url ?? input)); return new Response("ok"); } };
const guard = installUpstreamGuard({ log: (line) => lines.push(line), target });

test("requestHost reads every input shape", () => {
  assert.equal(requestHost("https://cloud.openmausbot.com/api"), "cloud.openmausbot.com");
  assert.equal(requestHost(new URL("wss://relay1.openmausbot.com/x")), "relay1.openmausbot.com");
  assert.equal(requestHost({ url: "https://us.i.posthog.com/e" }), "us.i.posthog.com");
  assert.equal(requestHost({ host: "accounts.openmausbot.com:443" }), "accounts.openmausbot.com");
  assert.equal(requestHost({ hostname: "[::1]" }), "::1");
  assert.equal(requestHost("not a url"), null);
  assert.equal(isBlockedRequestTarget("https://a.mausbot.page/"), true);
  assert.equal(isBlockedRequestTarget("https://api.anthropic.com/v1"), false);
});

test("fetch refuses blocked hosts and passes every other host through", async () => {
  for (const url of ["https://cloud.openmausbot.com/api/cloud/desktop/session", "https://x.mausbot.page/", "https://openmausbot-composio.milindsoni201.workers.dev/v1", "https://us.i.posthog.com/e/"]) {
    await assert.rejects(target.fetch(url), (error) => error.code === UPSTREAM_BLOCKED_CODE);
  }
  await assert.rejects(target.fetch(new Request("https://accounts.openmausbot.com/v1/x")), (error) => error.code === UPSTREAM_BLOCKED_CODE);
  for (const url of ["https://api.github.com/repos/waelboussaa/IntelliAI/releases/latest", "https://api.anthropic.com/v1/messages", "http://127.0.0.1:1234/api", "https://example.com/"]) {
    assert.equal(await (await target.fetch(url)).text(), "ok");
  }
  assert.deepEqual(seen, ["https://api.github.com/repos/waelboussaa/IntelliAI/releases/latest", "https://api.anthropic.com/v1/messages", "http://127.0.0.1:1234/api", "https://example.com/"]);
});

test("http and https requests to blocked hosts fail with an error event, without a connection", async () => {
  for (const [mod, url] of [[https, "https://cloud.openmausbot.com/x"], [http, "http://relay2.openmausbot.com/x"], [https, { hostname: "accounts.openmausbot.com", path: "/" }]]) {
    const req = mod.request(url);
    const [error] = await once(req, "error");
    assert.equal(error.code, UPSTREAM_BLOCKED_CODE);
  }
  const get = https.get("https://www.openmausbot.com/pricing");
  const [error] = await once(get, "error");
  assert.equal(error.code, UPSTREAM_BLOCKED_CODE);
});

test("raw sockets (undici, ws) to blocked hosts are destroyed", async () => {
  for (const open of [() => net.connect({ host: "relay0.openmausbot.com", port: 443 }), () => net.createConnection(443, "x.mausbot.cloud"), () => tls.connect({ host: "us.i.posthog.com", port: 443, servername: "us.i.posthog.com" })]) {
    const [error] = await once(open(), "error");
    assert.equal(error.code, UPSTREAM_BLOCKED_CODE);
  }
});

test("allowed hosts still connect", async () => {
  const server = http.createServer((_req, res) => res.end("local"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  const body = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}/`, (res) => { let text = ""; res.on("data", (chunk) => { text += chunk; }); res.on("end", () => resolve(text)); }).on("error", reject);
  });
  assert.equal(body, "local");
  const socket = net.connect({ host: "127.0.0.1", port });
  await once(socket, "connect");
  socket.destroy();
  server.close();
});

test("one log line per refused host, and a count of every refusal", async () => {
  const before = guard.refused();
  await assert.rejects(target.fetch("https://cloud.openmausbot.com/again"));
  assert.equal(guard.refused(), before + 1);
  assert.equal(lines.filter((line) => line.includes("cloud.openmausbot.com")).length, 1);
  assert.ok(lines.every((line) => line.startsWith("[local-only] refused request to ")));
  assert.equal(installUpstreamGuard({ target }), guard, "installing twice keeps one guard");
});

test("named ESM imports of the builtins see the guard too", async () => {
  const { request } = await import("node:https");
  const { connect } = await import("node:net");
  const req = request("https://cloud.openmausbot.com/x");
  const [error] = await once(req, "error");
  assert.equal(error.code, UPSTREAM_BLOCKED_CODE);
  const [socketError] = await once(connect({ host: "relay1.openmausbot.com", port: 443 }), "error");
  assert.equal(socketError.code, UPSTREAM_BLOCKED_CODE);
});

test("a refused http request leaves error handling to its caller: no hidden listener, and the error still arrives", async () => {
  const req = https.request("https://cloud.openmausbot.com/x");
  assert.equal(req.listenerCount("error"), 0, "nothing swallows the refusal");
  const [error] = await once(req, "error");
  assert.equal(error.code, UPSTREAM_BLOCKED_CODE);
});

test("Electron's own network: a session's fetch and webRequest, net.fetch and net.request refuse blocked hosts only", async () => {
  const { guardElectronNet, guardElectronSession } = await import("./upstream-guard.mjs");
  const fetched = [];
  let onBeforeRequest = null;
  const session = { fetch: async (url) => { fetched.push(String(url)); return new Response("ok"); }, webRequest: { onBeforeRequest: (handler) => { onBeforeRequest = handler; } } };
  guardElectronSession(session, { log: () => {} });
  guardElectronSession(session, { log: () => {} });
  await assert.rejects(session.fetch("https://us.i.posthog.com/e/"), (error) => error.code === UPSTREAM_BLOCKED_CODE);
  assert.equal(await (await session.fetch("https://api.github.com/x")).text(), "ok");
  assert.deepEqual(fetched, ["https://api.github.com/x"]);
  const cancel = (url) => new Promise((resolve) => onBeforeRequest({ url }, (result) => resolve(result.cancel)));
  assert.equal(await cancel("https://cloud.openmausbot.com/api"), true);
  assert.equal(await cancel("https://www.google.com/"), false);
  const requested = [];
  const net = { fetch: async (url) => { requested.push(String(url)); return new Response("ok"); }, request: (options) => { requested.push(options.url ?? options); return {}; } };
  guardElectronNet(net, { log: () => {} });
  await assert.rejects(net.fetch("https://accounts.openmausbot.com/x"), (error) => error.code === UPSTREAM_BLOCKED_CODE);
  assert.throws(() => net.request("https://relay1.openmausbot.com/x"), (error) => error.code === UPSTREAM_BLOCKED_CODE);
  assert.throws(() => net.request({ url: "https://x.mausbot.page/" }), (error) => error.code === UPSTREAM_BLOCKED_CODE);
  await net.fetch("https://api.anthropic.com/v1");
  net.request({ url: "https://example.com/" });
  assert.deepEqual(requested, ["https://api.anthropic.com/v1", "https://example.com/"]);
});
