import "server-only";

import { z } from "zod";

// Treat blank values (e.g. `SUPABASE_URL=` in an env file) as unset.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const GOOGLE_AUTH_KEYS = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "SESSION_SECRET"] as const;

/**
 * Server-only environment. Validated on first import so a misconfigured
 * deployment fails at startup rather than on a user request.
 * No browser (`NEXT_PUBLIC_*`) variables are needed.
 */
const ServerEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

    /** "supabase" for deployments; "file" keeps users and progress in a local JSON file (development). */
    PROGRESS_STORE: z.enum(["file", "supabase"]).default("file"),
    /** File store only. Relative paths resolve from the working directory. */
    PROGRESS_FILE_PATH: z.string().min(1).default("data/progress.json"),
    /** Supabase store only: project URL, e.g. https://abcd.supabase.co */
    SUPABASE_URL: optional(z.url({ protocol: /^https?$/ })),
    /** Supabase store only: the secret key (sb_secret_…) or legacy service_role key. Never expose it. */
    SUPABASE_SECRET_KEY: optional(z.string().min(20)),

    /** Public URL of the site, used for the Google redirect URI. No trailing slash. */
    APP_URL: z
      .url({ protocol: /^https?$/ })
      .transform((url) => url.replace(/\/+$/, ""))
      .default("http://localhost:3000"),
    /** Google OAuth client (Google Cloud Console -> APIs & Services -> Credentials). */
    GOOGLE_CLIENT_ID: optional(z.string().min(10)),
    GOOGLE_CLIENT_SECRET: optional(z.string().min(10)),
    /** Signs session cookies. At least 32 random characters, e.g. `openssl rand -base64 48`. */
    SESSION_SECRET: optional(z.string().min(32, "SESSION_SECRET must be at least 32 characters")),
    /**
     * Vercel sends `Authorization: Bearer <CRON_SECRET>` to cron endpoints when
     * this is set in the project. Protects /api/cron/keep-alive.
     */
    CRON_SECRET: optional(z.string().min(16, "CRON_SECRET must be at least 16 characters")),
    /**
     * LOCAL DEVELOPMENT ONLY. With `npm run dev`, every request is treated as
     * signed in as this email, so no Google sign-in is needed while testing.
     * Ignored by tests and local production builds; refused on Vercel.
     */
    DEV_AUTO_SIGN_IN_EMAIL: optional(z.email()),
  })
  .superRefine((value, ctx) => {
    if (value.PROGRESS_STORE === "supabase") {
      for (const key of ["SUPABASE_URL", "SUPABASE_SECRET_KEY"] as const) {
        if (!value[key])
          ctx.addIssue({ code: "custom", path: [key], message: `${key} is required when PROGRESS_STORE=supabase` });
      }
    }
    // Sign-in is optional while developing, but a production build must have it.
    if (value.NODE_ENV === "production") {
      // Only `next dev` ever uses it; on Vercel, fail loudly rather than leave it set by mistake.
      if (value.DEV_AUTO_SIGN_IN_EMAIL && process.env.VERCEL) {
        ctx.addIssue({
          code: "custom",
          path: ["DEV_AUTO_SIGN_IN_EMAIL"],
          message: "DEV_AUTO_SIGN_IN_EMAIL signs everyone in automatically and must never be set in production",
        });
      }
      for (const key of GOOGLE_AUTH_KEYS) {
        if (!value[key]) ctx.addIssue({ code: "custom", path: [key], message: `${key} is required in production` });
      }
    }
  });

const parsed = ServerEnvSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(`Invalid environment variables:\n${z.prettifyError(parsed.error)}`);
}

export const env = parsed.data;

/** True when Google sign-in is fully configured. */
export const isGoogleAuthConfigured = GOOGLE_AUTH_KEYS.every((key) => Boolean(env[key]));
