import { env, isGoogleAuthConfigured } from "@/env";
import { safeReturnTo } from "@/features/auth/schemas/auth";
import { oauthCookieHeaders } from "@/server/auth/oauth-cookies";
import { createAuthorizationRequest } from "@/server/integrations/google/oauth";
import { logger } from "@/server/lib/logger";

/**
 * GET /api/auth/login?returnTo=/map
 * Starts Google sign-in: remembers a random `state`, the PKCE verifier and
 * where to return (short-lived httpOnly cookies), then redirects to Google.
 */
export async function GET(request: Request) {
  const returnTo = safeReturnTo(new URL(request.url).searchParams.get("returnTo"));

  if (!isGoogleAuthConfigured) {
    return Response.redirect(`${env.APP_URL}/sign-in?error=not_configured`, 303);
  }

  try {
    const state = crypto.randomUUID();
    const { url, codeVerifier } = await createAuthorizationRequest(state);
    const headers = new Headers({ Location: url, "Cache-Control": "no-store" });
    for (const cookie of oauthCookieHeaders({ state, codeVerifier, returnTo })) headers.append("Set-Cookie", cookie);
    return new Response(null, { status: 303, headers });
  } catch (error) {
    logger.error("auth.login_failed", { error });
    return Response.redirect(`${env.APP_URL}/sign-in?error=failed`, 303);
  }
}
