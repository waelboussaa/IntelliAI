import { z } from "zod";

import { accountSession, createAuth, deleteExpiredVerifications } from "./auth";
import { recordClient } from "./clients";
import { readConfig, type AccountsConfig } from "./config";
import { errorResponse, HTTPError, json, preflight, secureResponse, withBoundedRequestBody } from "./http";
import { limitedOTPResponse } from "./otp-rate-limit";

const SIGN_IN_OTP_PATH = "/api/auth/sign-in/email-otp";

const BETTER_AUTH_ERROR_CODES = new Map([
  ["INVALID_EMAIL", "invalid_email"],
  ["INVALID_OTP", "invalid_otp"],
  ["OTP_EXPIRED", "otp_expired"],
  ["TOO_MANY_ATTEMPTS", "rate_limited"],
  ["USER_NOT_FOUND", "invalid_otp"],
  ["VALIDATION_ERROR", "invalid_request"],
]);
const betterAuthErrorSchema = z.object({ code: z.string() }).loose();

function authStatusErrorCode(status: number): string {
  if (status === 400 || status === 422) return "invalid_request";
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 429) return "rate_limited";
  return "request_failed";
}

/** Better Auth's error bodies are dependency-owned prose; publish only stable lowercase codes. */
async function canonicalAuthResponse(response: Response): Promise<Response> {
  if (response.status >= 500) return errorResponse(500, "internal_error");
  if (response.status < 400 || response.status > 499) return response;
  const payload: unknown = await response.json().catch(() => null);
  const parsed = betterAuthErrorSchema.safeParse(payload);
  const code = BETTER_AUTH_ERROR_CODES.get(parsed.success ? parsed.data.code : "") ?? authStatusErrorCode(response.status);
  return errorResponse(response.status, code);
}

async function route(request: Request, env: Env, ctx: ExecutionContext, config: AccountsConfig, requestId: string) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return preflight(request, config);

  if (url.pathname.startsWith("/api/auth/")) {
    const limited = await limitedOTPResponse(request, env, config.authSecret);
    if (limited) return limited;
    const auth = createAuth(env, ctx, config, requestId);
    const response = await auth.handler(request);
    if (request.method === "POST" && url.pathname === SIGN_IN_OTP_PATH && response.status !== 429 && response.status < 500) {
      ctx.waitUntil(deleteExpiredVerifications(auth).catch(() => {
        console.error(JSON.stringify({ message: "expired verification sweep failed", requestId }));
      }));
    }
    return canonicalAuthResponse(response);
  }

  if (request.method === "GET" && url.pathname === "/v1/me") {
    const session = await accountSession(request, createAuth(env, ctx, config, requestId));
    if (!session) throw new HTTPError(401, "unauthorized");
    ctx.waitUntil(recordClient(request, env, session.user.id).catch(() => {
      console.error(JSON.stringify({ message: "client record failed", requestId }));
    }));
    return json({
      user: {
        id: session.user.id,
        email: session.user.email,
        createdAt: new Date(session.user.createdAt).getTime(),
      },
    });
  }
  return errorResponse(404, "not_found");
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const requestId = crypto.randomUUID();
    let config: AccountsConfig;
    try {
      config = readConfig(env);
    } catch {
      return secureResponse(errorResponse(503, "misconfigured"), request, null, requestId);
    }
    if (request.method === "GET" && new URL(request.url).pathname === "/healthz") {
      return secureResponse(json({ ok: true, service: "intelliai-accounts" }), request, null, requestId);
    }
    try {
      const origin = request.headers.get("origin");
      if (origin && !config.allowedOrigins.has(origin)) {
        return secureResponse(errorResponse(403, "origin_not_allowed"), request, config, requestId);
      }
      const bounded = await withBoundedRequestBody(request);
      return secureResponse(await route(bounded, env, ctx, config, requestId), request, config, requestId);
    } catch (error) {
      if (error instanceof HTTPError) return secureResponse(errorResponse(error.status, error.code), request, config, requestId);
      console.error(JSON.stringify({ message: "request failed", requestId }));
      return secureResponse(errorResponse(500, "internal_error"), request, config, requestId);
    }
  },
} satisfies ExportedHandler<Env>;
