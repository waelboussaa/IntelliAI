import { z } from "zod";

const secretSchema = z.string().min(32);
const emailSchema = z.email().max(254);
const MAX_ALLOWED_ORIGINS = 16;

export interface AccountsConfig {
  authBaseURL: string;
  allowedOrigins: ReadonlySet<string>;
  emailFrom: string;
  authSecret: string;
}

function exactHTTPSOrigin(value: string, label: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be a valid HTTPS origin`);
  }
  const loopback = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if ((url.protocol !== "https:" && !loopback) || url.origin !== value) throw new Error(`${label} must be a valid HTTPS origin`);
  return url.origin;
}

export function readConfig(env: Env): AccountsConfig {
  const authSecret = secretSchema.safeParse(env.BETTER_AUTH_SECRET);
  if (!authSecret.success) throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters");
  const emailFrom = emailSchema.safeParse(env.EMAIL_FROM);
  if (!emailFrom.success) throw new Error("EMAIL_FROM must be a valid email address");
  const authBaseURL = exactHTTPSOrigin(env.BETTER_AUTH_URL, "BETTER_AUTH_URL");
  const values = (env.ALLOWED_ORIGINS ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  if (values.length > MAX_ALLOWED_ORIGINS) throw new Error("ALLOWED_ORIGINS contains too many entries");
  const allowedOrigins = new Set(values.map((value) => exactHTTPSOrigin(value, "ALLOWED_ORIGINS")));
  allowedOrigins.add(authBaseURL);
  return { authBaseURL, allowedOrigins, emailFrom: emailFrom.data, authSecret: authSecret.data };
}
