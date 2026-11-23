const MAX_FIELD = 64;
const FIELD = /^[\w .+()-]+$/;

function field(value: string | null): string | null {
  const clean = value?.trim().slice(0, MAX_FIELD) ?? "";
  return clean && FIELD.test(clean) ? clean : null;
}

/** Records the app version and OS a signed-in desktop reports on `GET /v1/me`. */
export async function recordClient(request: Request, env: Env, userId: string): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO account_clients (user_id, app_version, os, last_seen_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET app_version = excluded.app_version, os = excluded.os, last_seen_at = excluded.last_seen_at`,
  ).bind(userId, field(request.headers.get("x-intelliai-version")), field(request.headers.get("x-intelliai-os")), Date.now()).run();
}
