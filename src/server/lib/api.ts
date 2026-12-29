import "server-only";

import { z } from "zod";

import { logger } from "@/server/lib/logger";
import { ProgressStoreUnavailableError } from "@/server/repositories/progress-repository";

export type ApiErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "payload_too_large"
  | "unsupported_media_type"
  | "too_many_requests"
  | "internal_error"
  | "service_unavailable";

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  payload_too_large: 413,
  unsupported_media_type: 415,
  too_many_requests: 429,
  internal_error: 500,
  service_unavailable: 503,
};

/** An error that is safe to show to API clients. */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const NO_STORE = { "Cache-Control": "no-store" };

export function jsonOk<T>(data: T, requestId: string, init: { status?: number; headers?: HeadersInit } = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Request-Id", requestId);
  return Response.json({ data }, { status: init.status ?? 200, headers });
}

function jsonError(code: ApiErrorCode, message: string, requestId: string): Response {
  return Response.json(
    { error: { code, message } },
    { status: STATUS[code], headers: { ...NO_STORE, "X-Request-Id": requestId } },
  );
}

const RequestIdSchema = z.string().regex(/^[A-Za-z0-9-]{8,64}$/);

function requestIdFor(request: Request): string {
  const incoming = RequestIdSchema.safeParse(request.headers.get("x-request-id"));
  return incoming.success ? incoming.data : crypto.randomUUID();
}

type Handler = (requestId: string) => Promise<Response>;

/**
 * Runs a route handler with a request ID, timing log and a consistent error
 * shape. Unexpected errors are logged in full but reported to the client only
 * as a generic message.
 */
export async function handleApiRequest(request: Request, event: string, handler: Handler): Promise<Response> {
  const requestId = requestIdFor(request);
  const started = performance.now();
  try {
    const response = await handler(requestId);
    logger.info(event, { requestId, method: request.method, status: response.status, durationMs: elapsed(started) });
    return response;
  } catch (error) {
    if (error instanceof ApiError) {
      logger.warn(event, { requestId, method: request.method, status: STATUS[error.code], errorCode: error.code });
      return jsonError(error.code, error.message, requestId);
    }
    if (error instanceof ProgressStoreUnavailableError) {
      logger.error(event, { requestId, method: request.method, status: 503, durationMs: elapsed(started), error });
      return jsonError("service_unavailable", "Couldn't reach the database. Please try again in a moment.", requestId);
    }
    logger.error(event, { requestId, method: request.method, status: 500, durationMs: elapsed(started), error });
    return jsonError("internal_error", "Something went wrong. Please try again.", requestId);
  }
}

function elapsed(started: number) {
  return Math.round(performance.now() - started);
}

const MAX_JSON_BODY_BYTES = 1024;

/**
 * Reads and validates a small JSON body from a browser mutation.
 *
 * Requiring `application/json` means cross-site pages cannot send this request
 * without a CORS preflight (which we never approve), and the Origin check
 * rejects any cross-origin browser request outright.
 */
export async function readJsonBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  assertSameOrigin(request);

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw new ApiError("unsupported_media_type", "Content-Type must be application/json");
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_JSON_BODY_BYTES) {
    throw new ApiError("payload_too_large", "Request body is too large");
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ApiError("bad_request", "Request body must be valid JSON");
  }

  const result = schema.safeParse(json);
  if (!result.success) {
    throw new ApiError("bad_request", z.prettifyError(result.error));
  }
  return result.data;
}

/** Rejects cross-origin browser requests. Also used by mutations without a body. */
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  // Non-browser clients (curl, scripts) do not send Origin.
  if (!origin) return;

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ApiError("forbidden", "Cross-origin requests are not allowed");
  }
  if (originHost !== host) {
    throw new ApiError("forbidden", "Cross-origin requests are not allowed");
  }
}
