-- The account basics IntelliAI records besides Better Auth's user row (email,
-- sign-up date) and session rows (sign-ins): the app version and OS a signed-in
-- desktop last reported, and when. Nothing about chats or usage.
CREATE TABLE account_clients (
  user_id TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  app_version TEXT,
  os TEXT,
  last_seen_at INTEGER NOT NULL
);
