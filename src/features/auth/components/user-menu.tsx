"use client";

import { LogOut, Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { signInHref } from "@/features/auth/services/auth-api";
import { useSession, useSignOut } from "@/features/auth/hooks/use-session";
import { Button, buttonClasses } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";

function Avatar({ name, picture }: { name: string; picture: string | null }) {
  if (picture) {
    // Google profile photos are small; next/image would need their domain allow-listed for no real gain.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={picture} alt="" referrerPolicy="no-referrer" className="size-8 rounded-full" />;
  }
  return (
    <span
      aria-hidden
      className="flex size-8 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** Header account control: "Sign in" when signed out, avatar menu with "Sign out" when signed in. */
export function UserMenu() {
  const { user, isLoading, signInAvailable, devAutoSignIn } = useSession();
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (
        event instanceof KeyboardEvent ? event.key === "Escape" : !containerRef.current?.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (isLoading) return <Skeleton className="size-11 rounded-full" />;

  if (!user) {
    if (!signInAvailable) return null;
    return (
      <a
        href={signInHref("/map")}
        // Come back to the page the user is on (read at click time, so the header needs no URL while rendering).
        onClick={(event) => {
          event.currentTarget.href = signInHref(window.location.pathname);
        }}
        className={buttonClasses({ variant: "secondary" })}
      >
        Sign in
      </a>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Account: ${user.name}`}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        className="rounded-full"
      >
        <Avatar name={user.name} picture={user.picture} />
      </Button>
      <div
        id={menuId}
        hidden={!open}
        className="absolute top-full right-0 z-50 mt-2 w-64 rounded-card border border-border bg-surface p-3 shadow-card"
      >
        <p className="truncate font-medium">{user.name}</p>
        <p className="truncate text-sm text-muted-foreground">{user.email}</p>
        <Link
          href="/settings/sharing"
          onClick={() => setOpen(false)}
          className={buttonClasses({ variant: "secondary", className: "mt-3 w-full" })}
        >
          <Share2 className="size-4" aria-hidden /> Share my map
        </Link>
        {devAutoSignIn ? (
          // Signing out would do nothing here: the next request signs you straight back in.
          <p className="mt-3 rounded-control bg-primary-soft px-3 py-2 text-sm text-primary">
            Signed in automatically (local dev server)
          </p>
        ) : (
          <Button
            variant="secondary"
            className="mt-2 w-full"
            onClick={() => signOut.mutate()}
            disabled={signOut.isPending}
          >
            <LogOut className="size-4" aria-hidden />
            {signOut.isPending ? "Signing out…" : "Sign out"}
          </Button>
        )}
        {signOut.isError ? (
          <p role="alert" className="mt-2 text-sm text-danger">
            {signOut.error.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
