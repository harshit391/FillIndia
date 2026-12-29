import "server-only";

import type { SessionUser } from "@/features/auth/schemas/auth";
import { getRequestUser } from "@/server/auth/session";
import { ApiError } from "@/server/lib/api";

/**
 * The signed-in user for an API request, or a 401. The user ID always comes
 * from the verified session, never from the URL or body, so one user can
 * never read or change another user's progress.
 */
export async function requireUser(request: Request): Promise<SessionUser> {
  const user = await getRequestUser(request);
  if (!user) throw new ApiError("unauthorized", "Sign in with Google to track your trips.");
  return user;
}
