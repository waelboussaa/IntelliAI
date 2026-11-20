export const UPSTREAM_BLOCKED_CODE: "ERR_INTELLIAI_UPSTREAM_BLOCKED";
export class UpstreamBlockedError extends Error {
  constructor(host: string);
  readonly code: typeof UPSTREAM_BLOCKED_CODE;
  readonly host: string;
}
/** The hostname a fetch input, http/net option object or URL names, or null when it names none. */
export function requestHost(input: unknown): string | null;
/** Whether a fetch/http/net target names a host the local-only edition never contacts. */
export function isBlockedRequestTarget(input: unknown): boolean;
/** Refuses every request to a blocked upstream host in this process; logs one line per refused host. */
export function installUpstreamGuard(options?: { log?: (line: string) => void; target?: { fetch?: typeof fetch } }): { refused(): number };
/** Refuses blocked hosts in an Electron session: its fetch rejects, and its webRequest cancels them. */
export function guardElectronSession(target: unknown, options?: { log?: (line: string) => void }): void;
/** net.fetch rejects and net.request throws for blocked hosts. */
export function guardElectronNet(net: unknown, options?: { log?: (line: string) => void }): void;
