/** How this CLI was started, so every command it prints can be pasted as is: `pnpm omb` in a checkout, the Docker
 * image's `docker compose exec omb openmausbot` (OMB_CLI_PREFIX), or plain `intelliai`, the installed command
 * (`openmausbot` stays as an alias of it). Never an `npx` form: IntelliAI is not published on npm, so a run from npx's
 * cache is someone else's package, and a printed `npx intelliai` would send people to it. */
export function cliPrefix(env: NodeJS.ProcessEnv = process.env, _script = process.argv[1] ?? ""): string {
  const fixed = env.OMB_CLI_PREFIX?.trim();
  if (fixed) return fixed;
  if (env.npm_lifecycle_event === "omb") return "pnpm omb";
  return "intelliai";
}

/** Whether this run comes from npx's cache: npm 7+ runs an `npx` package from its `_npx` folder (npm_command=exec alone
 * also marks `npx vitest`). Only for telling the install kind; nothing printed names npx. */
export function startedFromNpx(script = process.argv[1] ?? ""): boolean {
  return /[\\/]_npx[\\/]/.test(script);
}

/** `intelliai <rest>` the way this CLI was started. */
export function cliCommand(rest: string, env?: NodeJS.ProcessEnv, script?: string): string {
  return `${cliPrefix(env, script)} ${rest}`;
}
