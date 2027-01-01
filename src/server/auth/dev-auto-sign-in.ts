import "server-only";

import { env } from "@/env";
import type { SessionUser } from "@/features/auth/schemas/auth";
import { devPlaceholderSub } from "@/server/auth/dev-placeholder";
import { logger } from "@/server/lib/logger";
import { defaultRepositories } from "@/server/services/progress-service";

/**
 * LOCAL DEVELOPMENT ONLY: signs every request in as DEV_AUTO_SIGN_IN_EMAIL.
 *
 * Active only under `next dev` (NODE_ENV=development). Tests run with
 * NODE_ENV=test, and env.ts refuses production builds that set the variable,
 * so this can never be reached on a deployed site.
 */
export const devAutoSignInEmail = env.NODE_ENV === "development" ? (env.DEV_AUTO_SIGN_IN_EMAIL ?? null) : null;

const globalForDev = globalThis as unknown as { fillIndiaDevUser?: Promise<SessionUser> };

/**
 * The dev user: your existing account with that email if you have one (same
 * data as the live site when both use the same Supabase project), otherwise a
 * placeholder account. Resolved once per server process.
 */
export function getDevAutoSignInUser(): Promise<SessionUser> | null {
  const email = devAutoSignInEmail;
  if (!email) return null;
  globalForDev.fillIndiaDevUser ??= (async () => {
    const { users } = defaultRepositories();
    const existing = await users.findByEmail(email);
    const user = existing
      ? { id: existing.id, email: existing.email, name: existing.name, picture: existing.picture }
      : (
          await users.upsertGoogleUser(
            { sub: devPlaceholderSub(email), email, name: email.split("@")[0]!, picture: null },
            new Date(),
          )
        ).user;
    logger.warn("auth.dev_auto_sign_in_active", { userId: user.id, existingAccount: Boolean(existing) });
    return user;
  })().catch((error) => {
    // Don't cache a failure (e.g. the database was unreachable); try again next request.
    globalForDev.fillIndiaDevUser = undefined;
    throw error;
  });
  return globalForDev.fillIndiaDevUser;
}
