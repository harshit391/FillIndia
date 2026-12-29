import { z } from "zod";

/** Browser-side JSON client for this app's API (`{ data }` on success, `{ error: { code, message } }` on failure). */

const ApiErrorBodySchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The API's error code (e.g. "conflict"), when the server sent one. */
    readonly code: string | null = null,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

const TIMEOUT_MS = 10_000;

export async function apiRequest<T>(url: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiClientError("Could not reach the server. Check your connection and try again.", 0);
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = ApiErrorBodySchema.safeParse(body);
    throw parsed.success
      ? new ApiClientError(parsed.data.error.message, response.status, parsed.data.error.code)
      : new ApiClientError("Unexpected server error", response.status);
  }

  const parsed = z.object({ data: schema }).safeParse(body);
  if (!parsed.success) throw new ApiClientError("The server sent an unexpected response", response.status);
  return parsed.data.data;
}

export const jsonBody = (method: "POST" | "PUT" | "DELETE", value?: unknown): RequestInit => ({
  method,
  headers: value === undefined ? undefined : { "Content-Type": "application/json" },
  body: value === undefined ? undefined : JSON.stringify(value),
});
