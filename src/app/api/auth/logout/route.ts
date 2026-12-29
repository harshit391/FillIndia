import { clearSessionCookieHeader } from "@/server/auth/session";
import { assertSameOrigin, handleApiRequest, jsonOk } from "@/server/lib/api";

/** POST /api/auth/logout: signs this browser out. */
export async function POST(request: Request) {
  return handleApiRequest(request, "api.auth.logout", async (requestId) => {
    assertSameOrigin(request);
    return jsonOk({ signedOut: true }, requestId, {
      headers: {
        "Set-Cookie": clearSessionCookieHeader(),
        // Also drop anything this site cached in the browser (as FutureLedger does).
        "Clear-Site-Data": '"cache", "storage"',
      },
    });
  });
}
