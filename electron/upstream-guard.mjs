// Fail-closed network guard for the local-only edition. Each switched-off upstream service already makes no call;
// this guard refuses any request that still names a blocked host, from either process: the Electron main process and
// the local server both install it at startup. Other hosts (model providers, the bots' sites, GitHub) pass untouched.
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import net from "node:net";
import tls from "node:tls";

import { isBlockedUpstreamHost, LOCAL_ONLY } from "./edition.mjs";

export const UPSTREAM_BLOCKED_CODE = "ERR_INTELLIAI_UPSTREAM_BLOCKED";

export class UpstreamBlockedError extends Error {
  constructor(host) {
    super(`IntelliAI is local-only: request to ${host} was refused.`);
    this.name = "UpstreamBlockedError";
    this.code = UPSTREAM_BLOCKED_CODE;
    this.host = host;
  }
}

/** The hostname a fetch input, http/net option object or URL names, or null when it names none. */
export function requestHost(input) {
  if (input === null || input === undefined) return null;
  if (typeof input === "string") {
    try { return new URL(input).hostname.replace(/^\[|\]$/gu, ""); } catch { return null; }
  }
  if (input instanceof URL) return input.hostname.replace(/^\[|\]$/gu, "");
  if (typeof input === "object") {
    if (typeof input.url === "string") return requestHost(input.url);
    const host = typeof input.hostname === "string" ? input.hostname : typeof input.host === "string" ? input.host.replace(/:\d+$/u, "") : null;
    if (host) return host.replace(/^\[|\]$/gu, "");
    if (typeof input.servername === "string") return input.servername;
  }
  return null;
}

/** Whether a fetch/http/net target names a host the local-only edition never contacts. */
export function isBlockedRequestTarget(input) {
  const host = requestHost(input);
  return host !== null && isBlockedUpstreamHost(host);
}

const PATCHED = Symbol.for("intelliai.upstreamGuard");

/**
 * Patches `fetch`, `http(s).request/get` and `net.connect`/`tls.connect` (which undici's fetch and WebSocket use) to
 * refuse blocked hosts. `log` gets one line per refused host. Returns how many requests were refused so far.
 */
export function installUpstreamGuard({ log = (line) => console.warn(line), target = globalThis } = {}) {
  if (!LOCAL_ONLY) return { refused: () => 0 };
  const existing = target[PATCHED];
  if (existing) return existing;
  let refused = 0;
  const logged = new Set();
  const refuse = (host) => {
    refused++;
    if (!logged.has(host)) {
      logged.add(host);
      try { log(`[local-only] refused request to ${host}: IntelliAI does not contact upstream services`); } catch {}
    }
    return new UpstreamBlockedError(host);
  };
  const check = (...candidates) => {
    for (const candidate of candidates) {
      const host = requestHost(candidate);
      if (host !== null && isBlockedUpstreamHost(host)) return refuse(host);
    }
    return null;
  };

  if (typeof target.fetch === "function") {
    const original = target.fetch;
    target.fetch = function guardedFetch(input, init) {
      const error = check(input);
      return error ? Promise.reject(error) : original.call(this, input, init);
    };
  }

  for (const mod of [http, https]) {
    for (const method of ["request", "get"]) {
      const original = mod[method];
      mod[method] = function guardedRequest(...args) {
        const error = check(args[0], typeof args[1] === "object" && typeof args[1] !== "function" ? args[1] : null);
        if (!error) return original.apply(this, args);
        const callback = args.find((arg) => typeof arg === "function");
        const options = { ...(typeof args[1] === "object" && args[1] !== null ? args[1] : {}), agent: undefined,
          host: "127.0.0.1", hostname: "127.0.0.1", port: 9,
          createConnection: (_opts, oncreate) => { process.nextTick(() => oncreate(error)); } };
        // The refusal arrives as the request's own "error" event on the next tick, like any failed connection: a caller
        // that listens hears it, and one that doesn't fails loudly instead of waiting forever.
        return original.call(this, options, callback);
      };
    }
  }

  const connectHost = (args) => {
    const [first, second] = args;
    if (typeof first === "object" && first !== null) return first.servername ?? first.host ?? null;
    if (typeof second === "string") return second;
    return null;
  };
  for (const [mod, methods] of [[net, ["connect", "createConnection"]], [tls, ["connect"]]]) {
    for (const method of methods) {
      const original = mod[method];
      mod[method] = function guardedConnect(...args) {
        const host = connectHost(args);
        const error = typeof host === "string" && isBlockedUpstreamHost(host) ? refuse(host) : null;
        if (!error) return original.apply(this, args);
        const socket = new net.Socket();
        process.nextTick(() => socket.destroy(error));
        return socket;
      };
    }
  }

  // Named imports (`import { request } from "node:https"`) read the builtin's ESM exports, which only this updates.
  syncBuiltinESMExports();
  const guard = { refused: () => refused };
  target[PATCHED] = guard;
  return guard;
}

/**
 * Electron's own network stack (net.fetch, net.request, session.fetch, and every page in a session) does not go
 * through Node's sockets. This refuses blocked hosts there: each session's fetch, and its webRequest cancels them.
 * Call it for the default session as soon as the app is ready, and for every session it creates.
 */
export function guardElectronSession(target, { log = (line) => console.warn(line) } = {}) {
  if (!LOCAL_ONLY || !target || target[PATCHED]) return;
  target[PATCHED] = true;
  const refused = (url) => {
    const host = requestHost(url) ?? "";
    try { log(`[local-only] refused request to ${host}: IntelliAI does not contact upstream services`); } catch {}
    return new UpstreamBlockedError(host);
  };
  if (typeof target.fetch === "function") {
    const original = target.fetch;
    target.fetch = function guardedSessionFetch(input, init) {
      return isBlockedRequestTarget(input) ? Promise.reject(refused(input)) : original.call(this, input, init);
    };
  }
  target.webRequest?.onBeforeRequest?.((details, callback) => {
    const cancel = isBlockedRequestTarget(details.url);
    if (cancel) refused(details.url);
    callback({ cancel });
  });
}

/** net.fetch and net.request in the main process refuse blocked hosts: fetch rejects, request throws at once. */
export function guardElectronNet(net, { log = (line) => console.warn(line) } = {}) {
  if (!LOCAL_ONLY || !net || net[PATCHED]) return;
  net[PATCHED] = true;
  const refused = (input) => {
    const host = requestHost(input) ?? "";
    try { log(`[local-only] refused request to ${host}: IntelliAI does not contact upstream services`); } catch {}
    return new UpstreamBlockedError(host);
  };
  if (typeof net.fetch === "function") {
    const original = net.fetch;
    net.fetch = function guardedNetFetch(input, init) { return isBlockedRequestTarget(input) ? Promise.reject(refused(input)) : original.call(this, input, init); };
  }
  if (typeof net.request === "function") {
    const original = net.request;
    net.request = function guardedNetRequest(options, ...rest) {
      if (isBlockedRequestTarget(options)) throw refused(options);
      return original.call(this, options, ...rest);
    };
  }
}
