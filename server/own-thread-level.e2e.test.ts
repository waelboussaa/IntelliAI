// A thread a bot opens on itself (start_thread) never runs above the conversation it was opened from: a conversation the
// person set below the bot's own level stays there, with or without a model named, also through report_back.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

import { launchVerificationServer, type VerificationServer } from "../scripts/control-omb.ts";
import { hostTimeout } from "./testing/host-timeout.ts";

const key = randomBytes(32).toString("hex");
let fixture: VerificationServer;

async function api(method: string, path: string, body?: unknown, token?: string) {
  const response = await fetch(fixture.info.url + path, {
    method, headers: { "content-type": "application/json", origin: fixture.info.url, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20_000),
  });
  return { status: response.status, body: await response.json().catch(() => null) as any };
}
async function mint(botId: string, threadId: string) {
  const response = await fetch(fixture.info.url + "/api/testing/internal-capability", {
    method: "POST", headers: { "content-type": "application/json", "x-openmausbot-test-capability": key },
    body: JSON.stringify({ botId, threadId, kind: "agents" }),
  });
  expect(response.status).toBe(201);
  return (await response.json() as any).token as string;
}
const thread = async (botId: string, threadId: string) =>
  ((await api("GET", "/api/bots?messages=0")).body.bots.find((bot: any) => bot.id === botId).tasks as any[]).find((task) => task.threadId === threadId);
/** The person's own line in `threadId`, answered by the fake engine, as a start_thread request follows one. */
async function asked(botId: string, threadId: string, text: string) {
  expect((await api("POST", `/api/bots/${botId}/messages`, { threadId, text })).status).toBe(202);
  await expect.poll(async () => (await thread(botId, threadId))?.busy, { timeout: hostTimeout(30_000) }).toBe(false);
}

beforeAll(async () => { fixture = await launchVerificationServer({ ...process.env, OMB_TEST_INTERNAL_CAPABILITY_KEY: key }); }, 90_000);
afterAll(async () => { await fixture?.close(); });

it("a conversation below its bot's level opens its own threads at its level, never the bot's", async () => {
  const bot = (await api("POST", "/api/bots", { name: "Old helper", settings: { approvalMode: "full" } })).body.bot;
  expect(bot.approvalMode).toBe("full");
  for (const level of ["ask", "edits", "auto"] as const) {
    const source = (await api("POST", `/api/bots/${bot.id}/tasks`, { title: `On ${level}` })).body.task;
    expect((await api("PATCH", `/api/bots/${bot.id}/tasks/${source.threadId}`, { approvalMode: level })).status).toBe(200);
    expect((await thread(bot.id, source.threadId)).approvalMode).toBe(level);
    await asked(bot.id, source.threadId, `Open a thread of your own to check the ${level} export.`);
    const token = await mint(bot.id, source.threadId);
    for (const body of [{ title: `${level} check`, message: "Check the export." },
      { title: `${level} check on a model`, message: "Check the export.", modelSelection: bot.modelSelection },
      { title: `${level} check reporting back`, message: "Check the export.", reportBack: true }]) {
      const opened = await api("POST", "/api/internal/threads", body, token);
      expect(opened.status, JSON.stringify(opened.body)).toBeLessThan(300);
      const made = await thread(bot.id, opened.body.threadId);
      expect(made.approvalMode, `${level} ${JSON.stringify(body)}`).toBe(level);
      expect(made.autoApprove ?? false).toBe(level === "auto");
      expect(made.alwaysAllow ?? []).toEqual([]);
    }
  }
}, hostTimeout(180_000));

it("a conversation at its bot's level still opens threads at the bot's level", async () => {
  const bot = (await api("POST", "/api/bots", { name: "Full helper", settings: { approvalMode: "full" } })).body.bot;
  await asked(bot.id, bot.threadId, "Open a thread of your own to check the totals.");
  const opened = await api("POST", "/api/internal/threads", { title: "Totals", message: "Check the totals." }, await mint(bot.id, bot.threadId));
  expect(opened.status, JSON.stringify(opened.body)).toBeLessThan(300);
  expect((await thread(bot.id, opened.body.threadId)).approvalMode).toBe("full");
}, hostTimeout(90_000));
