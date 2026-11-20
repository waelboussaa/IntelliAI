import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { BLOCKED_UPSTREAM_HOST_SUFFIXES, LOCAL_ONLY, isBlockedUpstreamHost, isBlockedUpstreamUrl } from "./edition.mjs";

const sharedSource = readFileSync(new URL("../shared/edition.ts", import.meta.url), "utf8");

test("the Electron mirror matches shared/edition.ts", () => {
  const list = sharedSource.match(/BLOCKED_UPSTREAM_HOST_SUFFIXES = \[([\s\S]*?)\]/u);
  assert.ok(list, "shared/edition.ts declares BLOCKED_UPSTREAM_HOST_SUFFIXES");
  const shared = [...list[1].matchAll(/"([^"]+)"/gu)].map((m) => m[1]);
  assert.deepEqual([...BLOCKED_UPSTREAM_HOST_SUFFIXES], shared);
  assert.match(sharedSource, /export const LOCAL_ONLY = true;/u);
  assert.equal(LOCAL_ONLY, true);
});

test("blocks upstream hosts and their subdomains only", () => {
  for (const host of ["accounts.openmausbot.com", "cloud.openmausbot.com", "relay1.openmausbot.com", "abc.mausbot.page", "x.mausbot.cloud", "us.i.posthog.com", "openmausbot-composio.milindsoni201.workers.dev", "omb-cloud-staging.fly.dev", "OPENMAUSBOT.COM."]) {
    assert.equal(isBlockedUpstreamHost(host), true, host);
  }
  for (const host of ["intelliaihq.com", "notopenmausbot.com", "github.com", "api.anthropic.com", "localhost", "127.0.0.1", "other.workers.dev", "my-app.fly.dev"]) {
    assert.equal(isBlockedUpstreamHost(host), false, host);
  }
});

test("URL helper", () => {
  assert.equal(isBlockedUpstreamUrl("https://www.openmausbot.com/pricing"), true);
  assert.equal(isBlockedUpstreamUrl(new URL("https://github.com/waelboussaa/IntelliAI")), false);
  assert.equal(isBlockedUpstreamUrl("not a url"), false);
});
