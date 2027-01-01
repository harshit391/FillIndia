import "server-only";

import { jwtVerify, SignJWT } from "jose";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import { env } from "@/env";
import { getDevAutoSignInUser } from "@/server/auth/dev-auto-sign-in";
import type { SessionUser } from "@/features/auth/schemas/auth";

/**
 * Sessions are a signed JWT (HS256, SESSION_SECRET) in an httpOnly cookie.
 * No session table is needed; rotating SESSION_SECRET signs everyone out.
 */

export const SESSION_COOKIE = "fillindia_session";
const SESSION_DAYS = 30;
const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;
const ISSUER = "fillindia";

const ClaimsSchema = z.object({
  sub: z.uuid(),
  email: z.string(),
  name: z.string(),
  picture: z.string().nullable(),
});

function secretKey(): Uint8Array | null {
  return env.SESSION_SECRET ? new TextEncoder().encode(env.SESSION_SECRET) : null;
}

export async function createSessionToken(user: SessionUser, now: Date = new Date()): Promise<string> {
  const key = secretKey();
  if (!key) throw new Error("SESSION_SECRET is not configured");
  const issuedAt = Math.floor(now.getTime() / 1000);
  return new SignJWT({ email: user.email, name: user.name, picture: user.picture })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer(ISSUER)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + SESSION_SECONDS)
    .sign(key);
}

/** Returns the signed-in user, or null for a missing, tampered or expired token. */
export async function verifySessionToken(
  token: string | undefined,
  now: Date = new Date(),
): Promise<SessionUser | null> {
  const key = secretKey();
  if (!key || !token) return null;
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      issuer: ISSUER,
      currentDate: now,
    });
    const claims = ClaimsSchema.safeParse(payload);
    if (!claims.success) return null;
    const { sub, ...profile } = claims.data;
    return { id: sub, ...profile };
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return undefined;
}

/** The signed-in user for a route handler request. */
export async function getRequestUser(request: Request): Promise<SessionUser | null> {
  const user = await verifySessionToken(readCookie(request, SESSION_COOKIE));
  return user ?? (await getDevAutoSignInUser()) ?? null;
}

/** The signed-in user in a Server Component (reads cookies, so render it inside <Suspense>). */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // Verifying checks expiry against the current time. Tell Next.js this is
  // request-time work, or (with Partial Prefetching) reading the clock after
  // cookies() is a prerender error.
  await io();
  const user = await verifySessionToken(token);
  return user ?? (await getDevAutoSignInUser()) ?? null;
}

const secureFlag = () => (env.NODE_ENV === "production" ? "; Secure" : "");

/**
 * SameSite=Lax (not Strict) so the cookie is sent on the top-level redirect
 * back from Google. Mutations are still protected by the Origin and
 * Content-Type checks in server/lib/api.ts.
 */
export function sessionCookieHeader(token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${secureFlag()}`;
}

export function clearSessionCookieHeader(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag()}`;
}
