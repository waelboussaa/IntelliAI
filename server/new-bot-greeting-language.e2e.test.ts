import { afterAll, beforeAll, expect, it } from "vitest";

import { launchRestartableServer, type RestartableServer } from "./testing/restartable-server.ts";

// The language a person picks in the app reaches the server only by its presence pings; a new bot made after the pick
// greets in it, and a later switch reaches the next new bot.
let server: RestartableServer;
beforeAll(async () => { server = await launchRestartableServer(); }, 60_000);
afterAll(async () => { await server?.close(); });

const api = async (method: string, path: string, body?: unknown) => {
  const response = await fetch(server.url + path, {
    method, headers: { origin: server.url, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  expect(response.ok, `${method} ${path}`).toBe(true);
  return response.json() as Promise<any>;
};

const greetingAfterPicking = async (language: string): Promise<string> => {
  await api("POST", "/api/presence/active", { source: "desktop", language });
  const { bot } = await api("POST", "/api/bots", { name: `Scout ${language}` });
  const { messages } = await api("GET", `/api/threads/${bot.threadId}/messages?limit=10`);
  return (messages as Array<{ role: string; text?: string }>).find((message) => message.role === "bot")?.text ?? "";
};

it("greets a new bot in the language picked in the app, and follows a switch to the next one", async () => {
  expect(await greetingAfterPicking("fr")).toMatch(/^Bonjour.*je suis Scout fr\./u);
  expect(await greetingAfterPicking("ar")).toMatch(/^مرحبا.*أنا Scout ar\./u);
  expect(await greetingAfterPicking("aeb")).toMatch(/^عسلامة.*أنا Scout aeb\./u);
  const arabizi = await greetingAfterPicking("aeb-Latn");
  expect(arabizi).toMatch(/^3aslema.*ena Scout aeb-Latn\./u);
  expect(arabizi).not.toMatch(/[؀-ۿ]/u);
  expect(await greetingAfterPicking("en")).toMatch(/^Hi.*I'm Scout en\./u);
}, 60_000);
