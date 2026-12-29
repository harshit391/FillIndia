import { isGoogleAuthConfigured } from "@/env";
import type { SessionResponse } from "@/features/auth/schemas/auth";
import { getRequestUser } from "@/server/auth/session";
import { handleApiRequest, jsonOk } from "@/server/lib/api";

/** GET /api/auth/session: who is signed in on this browser (user is null when signed out). */
export async function GET(request: Request) {
  return handleApiRequest(request, "api.auth.session", async (requestId) =>
    jsonOk<SessionResponse>(
      { user: await getRequestUser(request), signInAvailable: isGoogleAuthConfigured },
      requestId,
    ),
  );
}
