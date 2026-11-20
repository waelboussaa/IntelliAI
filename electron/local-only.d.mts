export const UPSTREAM_IPC_PREFIXES: readonly string[];
export function upstreamIpcChannel(channel: unknown): boolean;
export class LocalOnlyError extends Error {
  constructor(feature: string);
  readonly code: "local-only";
  readonly feature: string;
}
export const REFUSE: unique symbol;
/** Every gated IPC channel's answer, or REFUSE for one that rejects. */
export const UPSTREAM_IPC_ANSWERS: Readonly<Record<string, () => unknown>>;
export function upstreamIpcAnswer(channel: string): Promise<unknown>;
export function gateUpstreamIpc<T extends { handle: (...args: never[]) => unknown; on: (...args: never[]) => unknown }>(ipcMain: T, options?: { localOnly?: boolean }): T;
