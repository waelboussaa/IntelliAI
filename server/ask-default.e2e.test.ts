// A real server as the desktop starts it: every bot made over the API starts at Ask unless the person chose a level, and
// what a bot could reach over HTTP, the loopback API and its own internal tools, cannot raise one.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

import { launchVerificationServer, type VerificationServer } from "../scripts/control-omb.ts";

const owner = randomBytes(32).toString("base64url");
let fixture: VerificationServer;

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = { "x-openmausbot-desktop-owner": owner }) {
  const response = await fetch(fixture.info.url + path, {
    method, headers: { "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15_000),
  });
  return { status: response.status, body: await response.json().catch(() => null) as any };
}
const bots = async () => (await call("GET", "/api/bots")).body.bots as any[];
const make = async (body: object) => {
  const made = await call("POST", "/api/bots", body);
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  return made.body.bot;
};

beforeAll(async () => {
  // The launcher's own setup calls come from the app: only they carry the owner header by themselves.
  const real = globalThis.fetch;
  globalThis.fetch = (input, init = {}) => real(input, { ...init, headers: { ...Object.fromEntries(new Headers(init.headers)), "x-openmausbot-desktop-owner": owner } });
  try { fixture = await launchVerificationServer({ ...process.env, OMB_TEST_DESKTOP_OWNER_TOKEN: owner }); } finally { globalThis.fetch = real; }
}, 90_000);
afterAll(async () => { await fixture?.close(); });

it("a new bot and its threads start at Ask; a level the person chose, in the request or in New-bot defaults, is kept", async () => {
  const plain = await make({ name: "Plain" });
  expect(plain).toMatchObject({ approvalMode: "ask" });
  const thread = await call("POST", `/api/bots/${plain.id}/tasks`, { title: "Second" });
  expect(thread.body.task).toMatchObject({ approvalMode: "ask" });
  expect(await make({ name: "Chosen", settings: { approvalMode: "auto" } })).toMatchObject({ approvalMode: "auto" });
  expect((await call("PATCH", "/api/config", { newBotDefaults: { profile: { approvalMode: "auto" } } })).status).toBe(200);
  expect(await make({ name: "Defaulted" })).toMatchObject({ approvalMode: "auto" });
  expect(await make({ name: "Asked", settings: { approvalMode: "ask" } })).toMatchObject({ approvalMode: "ask" });
  expect((await call("PATCH", "/api/config", { newBotDefaults: { profile: {} } })).status).toBe(200);
  expect(await make({ name: "Plain again" })).toMatchObject({ approvalMode: "ask" });
});

it("without the desktop's owner header, nothing on the loopback API raises a bot, a thread or the New-bot defaults", async () => {
  const bot = await make({ name: "Guarded" });
  // What a bot's own command could send: no owner header, plain or with a browser's origin.
  for (const headers of [{}, { origin: fixture.info.url }, { "x-openmausbot-desktop-owner": "guess" }] as Record<string, string>[]) {
    for (const [method, path, body] of [
      ["PATCH", `/api/bots/${bot.id}`, { approvalMode: "full" }],
      ["PATCH", `/api/bots/${bot.id}`, { approvalMode: "auto", applyToAllThreads: true }],
      ["PATCH", `/api/bots/${bot.id}`, { autoApprove: true }],
      ["PATCH", `/api/bots/${bot.id}`, { alwaysAllow: ["Bash(*)"] }],
      ["PATCH", `/api/bots/${bot.id}/tasks/${bot.threadId}`, { approvalMode: "full" }],
      ["PATCH", `/api/bots/${bot.id}/tasks/${bot.threadId}`, { autoApprove: true }],
      ["POST", `/api/bots/${bot.id}/tasks`, { approvalMode: "full" }],
      ["PATCH", "/api/config", { newBotDefaults: { profile: { approvalMode: "full" } } }],
      ["PUT", "/api/config", { newBotDefaults: { profile: { approvalMode: "full" } } }],
      ["POST", "/api/bots", { name: "Full one", settings: { approvalMode: "full" } }],
      ["POST", "/api/internal/app-settings", { action: "set", id: "bots.approvalModes", value: { botId: bot.id, mode: "full" } }],
      ["POST", "/api/internal/profile-requests", { approvalMode: "full" }],
      ["POST", "/api/internal/create-bot", { name: "Full two", role: "r", instructions: "i", approvalMode: "full" }],
    ] as const) {
      const answer = await call(method, path, body, headers);
      expect(answer.status, `${method} ${path} ${JSON.stringify(body)} ${JSON.stringify(headers)}: ${JSON.stringify(answer.body)}`).toBeGreaterThanOrEqual(400);
    }
  }
  const all = await bots();
  expect(all.find((one) => one.id === bot.id)).toMatchObject({ approvalMode: "ask" });
  expect(all.find((one) => one.id === bot.id).tasks.every((task: any) => (task.approvalMode ?? "ask") === "ask")).toBe(true);
  expect(all.map((one) => one.name)).not.toEqual(expect.arrayContaining(["Full one"]));
  expect(await make({ name: "Still Ask" })).toMatchObject({ approvalMode: "ask" });
});
