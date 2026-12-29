"use client";

import { usePathname } from "next/navigation";

import { GoogleSignInButton } from "@/features/auth/components/google-sign-in-button";
import { useSession } from "@/features/auth/hooks/use-session";

/**
 * Asks signed-out visitors to sign in to track trips. Renders nothing while the
 * session is loading or when someone is signed in.
 */
export function SignInPrompt({ message = "Sign in to tick off trips and save your own map." }: { message?: string }) {
  const { user, isLoading, signInAvailable } = useSession();
  const pathname = usePathname();
  if (isLoading || user) return null;

  return (
    <div className="flex flex-col gap-3 rounded-card border border-border bg-surface px-4 py-3 text-sm md:flex-row md:items-center md:justify-between">
      <p className="text-muted-foreground">
        {signInAvailable ? message : "Sign-in isn't set up on this server yet, so progress can't be saved."}
      </p>
      {signInAvailable ? <GoogleSignInButton returnTo={pathname} /> : null}
    </div>
  );
}
