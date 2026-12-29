import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const REQUEST_TIMEOUT_MS = 8_000;

/** Fails slow requests instead of letting a serverless function hang until it is killed. */
const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

/**
 * Server-side Supabase client using the secret key, which bypasses Row Level
 * Security. It must never be imported into client code (enforced by
 * `server-only`). No user sessions are involved, so auth persistence is off.
 */
export function createSupabaseServerClient(url: string, secretKey: string): SupabaseClient {
  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithTimeout },
  });
}
