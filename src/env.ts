import "server-only";

import { z } from "zod";

/**
 * Server-only environment. Validated on first import so a misconfigured
 * deployment fails at startup rather than on a user request.
 * No browser (`NEXT_PUBLIC_*`) variables are needed yet.
 */
const ServerEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** Where completed-trip progress is stored. Relative paths resolve from the working directory. */
  PROGRESS_FILE_PATH: z.string().min(1).default("data/progress.json"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

const parsed = ServerEnvSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(`Invalid environment variables:\n${z.prettifyError(parsed.error)}`);
}

export const env = parsed.data;
