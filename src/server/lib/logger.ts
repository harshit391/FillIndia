import "server-only";

import { env } from "@/env";

type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

type SerializedError = { name?: string; code?: string; message: string; stack?: string; cause?: SerializedError };

/** Name, code and message (plus the cause chain) so failures are diagnosable. Never request data or secrets. */
function serializeError(error: unknown, depth = 0): SerializedError {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return {
      name: error.name,
      ...(typeof code === "string" ? { code } : {}),
      message: error.message,
      stack: env.NODE_ENV === "production" ? undefined : error.stack,
      ...(error.cause !== undefined && depth < 3 ? { cause: serializeError(error.cause, depth + 1) } : {}),
    };
  }
  // Supabase/PostgREST errors are plain objects: { code, message, details, hint }.
  if (error && typeof error === "object" && "message" in error) {
    const { code, message } = error as { code?: unknown; message: unknown };
    return { ...(typeof code === "string" ? { code } : {}), message: String(message) };
  }
  return { message: String(error) };
}

function write(level: Level, event: string, fields: Fields = {}) {
  if (LEVELS[level] < LEVELS[env.LOG_LEVEL]) return;
  const { error, ...rest } = fields;
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...rest,
    ...(error === undefined ? {} : { error: serializeError(error) }),
  };
  // One JSON object per line so log shippers can parse it.
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

/** Structured logger. Never pass secrets or personal data in `fields`. */
export const logger = {
  debug: (event: string, fields?: Fields) => write("debug", event, fields),
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields) => write("warn", event, fields),
  error: (event: string, fields?: Fields) => write("error", event, fields),
};
