import { z } from "zod";

export const SessionUserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  picture: z.string().nullable(),
});

/** Response of `GET /api/auth/session`. */
export const SessionResponseSchema = z.object({
  user: SessionUserSchema.nullable(),
  /** False when Google sign-in is not configured (local development without credentials). */
  signInAvailable: z.boolean(),
  /** True when the local dev server signs everyone in automatically (DEV_AUTO_SIGN_IN_EMAIL). */
  devAutoSignIn: z.boolean().default(false),
});

export type SessionUser = z.infer<typeof SessionUserSchema>;
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

/** Reasons the sign-in page can show after a failed attempt (never free text from a URL). */
export const SignInErrorSchema = z.enum(["state", "denied", "unverified_email", "failed", "not_configured"]);
export type SignInError = z.infer<typeof SignInErrorSchema>;

export const SIGN_IN_ERROR_MESSAGES: Record<SignInError, string> = {
  state: "Your sign-in link expired. Please try again.",
  denied: "Sign-in was cancelled.",
  unverified_email: "Your Google account's email address isn't verified.",
  failed: "We couldn't sign you in with Google. Please try again.",
  not_configured: "Google sign-in isn't set up on this server yet.",
};

/**
 * Only allow returning to a path on this site (e.g. "/map"), never another
 * origin ("//evil.example", "https://…") or the auth routes themselves.
 */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/map";
  if (value.startsWith("/api/") || value.startsWith("/sign-in")) return "/map";
  return value.slice(0, 200);
}
