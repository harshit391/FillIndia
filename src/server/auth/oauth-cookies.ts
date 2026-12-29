import "server-only";

import { env } from "@/env";
import { readCookie } from "@/server/auth/session";

/**
 * Short-lived cookies that carry the OAuth `state`, PKCE verifier and return
 * path from /api/auth/login to /api/auth/callback. Scoped to the callback path
 * and SameSite=Lax so they survive the redirect back from Google.
 */

const NAMES = {
  state: "fillindia_oauth_state",
  verifier: "fillindia_oauth_verifier",
  returnTo: "fillindia_oauth_return",
};
const PATH = "/api/auth";
const MAX_AGE_SECONDS = 10 * 60;

const attributes = (maxAge: number) =>
  `; Path=${PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${env.NODE_ENV === "production" ? "; Secure" : ""}`;

export function oauthCookieHeaders(values: { state: string; codeVerifier: string; returnTo: string }): string[] {
  return [
    `${NAMES.state}=${values.state}${attributes(MAX_AGE_SECONDS)}`,
    `${NAMES.verifier}=${values.codeVerifier}${attributes(MAX_AGE_SECONDS)}`,
    `${NAMES.returnTo}=${encodeURIComponent(values.returnTo)}${attributes(MAX_AGE_SECONDS)}`,
  ];
}

export function clearOauthCookieHeaders(): string[] {
  return Object.values(NAMES).map((name) => `${name}=${attributes(0)}`);
}

export function readOauthCookies(request: Request) {
  const returnTo = readCookie(request, NAMES.returnTo);
  let decoded: string | undefined;
  try {
    decoded = returnTo ? decodeURIComponent(returnTo) : undefined;
  } catch {
    decoded = undefined;
  }
  return {
    state: readCookie(request, NAMES.state),
    codeVerifier: readCookie(request, NAMES.verifier),
    returnTo: decoded,
  };
}
