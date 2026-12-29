import "server-only";

import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";

import { env } from "@/env";
import type { GoogleProfile } from "@/server/repositories/progress-repository";

/**
 * Google sign-in using the OAuth authorization-code flow with PKCE (same
 * approach as FutureLedger, plus PKCE). The client secret never leaves the
 * server, and the ID token is verified (signature, audience, issuer, expiry)
 * by google-auth-library before we trust any of it.
 */

export const GOOGLE_CALLBACK_PATH = "/api/auth/callback";

export class GoogleSignInError extends Error {
  constructor(
    readonly reason: "unverified_email" | "invalid_token",
    cause?: unknown,
  ) {
    super(`Google sign-in failed: ${reason}`, { cause });
    this.name = "GoogleSignInError";
  }
}

let client: OAuth2Client | null = null;

function getClient(): OAuth2Client {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new Error("Google sign-in is not configured (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)");
  }
  client ??= new OAuth2Client({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: `${env.APP_URL}${GOOGLE_CALLBACK_PATH}`,
  });
  return client;
}

/** Google's consent URL plus the PKCE verifier to keep (in a cookie) for the callback. */
export async function createAuthorizationRequest(state: string): Promise<{ url: string; codeVerifier: string }> {
  const oauth = getClient();
  const { codeVerifier, codeChallenge } = await oauth.generateCodeVerifierAsync();
  const url = oauth.generateAuthUrl({
    scope: ["openid", "email", "profile"],
    state,
    prompt: "select_account",
    code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256,
  });
  return { url, codeVerifier };
}

/** Exchanges the code from the callback for a verified Google profile. */
export async function exchangeCodeForProfile(code: string, codeVerifier: string): Promise<GoogleProfile> {
  const oauth = getClient();
  const { tokens } = await oauth.getToken({ code, codeVerifier });
  if (!tokens.id_token) throw new GoogleSignInError("invalid_token", "no id_token returned");

  const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: env.GOOGLE_CLIENT_ID! });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email) throw new GoogleSignInError("invalid_token", "missing sub or email");
  if (payload.email_verified !== true) throw new GoogleSignInError("unverified_email");

  return {
    sub: payload.sub,
    email: payload.email,
    name: payload.name?.trim() || payload.email.split("@")[0]!,
    picture: payload.picture ?? null,
  };
}
