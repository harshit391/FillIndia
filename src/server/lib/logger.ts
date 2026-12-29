import "server-only";

import { env } from "@/env";

type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: env.NODE_ENV === "production" ? undefined : error.stack };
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
