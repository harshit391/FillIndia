import { timingSafeEqual } from "node:crypto";

import { env } from "@/env";
import { safeReturnTo, type SignInError } from "@/features/auth/schemas/auth";
import { clearOauthCookieHeaders, readOauthCookies } from "@/server/auth/oauth-cookies";
import { createSessionToken, sessionCookieHeader } from "@/server/auth/session";
import { exchangeCodeForProfile, GoogleSignInError } from "@/server/integrations/google/oauth";
import { logger } from "@/server/lib/logger";
import { authService } from "@/server/services/progress-service";

function sameValue(a: string | undefined, b: string | null): boolean {
  if (!a || !b) return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function redirect(location: string, cookies: string[]): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

/**
 * GET /api/auth/callback?code=…&state=…
 * Google redirects here. Checks `state` against the cookie (CSRF), exchanges
 * the code with the PKCE verifier, verifies the ID token, signs the user in
 * and returns them to where they started.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const stored = readOauthCookies(request);
  const cleared = clearOauthCookieHeaders();
  const fail = (reason: SignInError) => redirect(`${env.APP_URL}/sign-in?error=${reason}`, cleared);

  if (params.get("error")) return fail("denied");

  const code = params.get("code");
  if (!code || !stored.codeVerifier || !sameValue(stored.state, params.get("state"))) {
    logger.warn("auth.callback_state_mismatch");
    return fail("state");
  }

  try {
    const profile = await exchangeCodeForProfile(code, stored.codeVerifier);
    const user = await authService.signInWithGoogle(profile);
    const token = await createSessionToken(user);
    return redirect(`${env.APP_URL}${safeReturnTo(stored.returnTo)}`, [...cleared, sessionCookieHeader(token)]);
  } catch (error) {
    if (error instanceof GoogleSignInError && error.reason === "unverified_email") return fail("unverified_email");
    logger.error("auth.callback_failed", { error });
    return fail("failed");
  }
}
