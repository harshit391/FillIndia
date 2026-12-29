"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/shared/components/ui/button";
import { isActivePath, NAV_ITEMS } from "@/shared/components/layout/nav-items";
import { cn } from "@/shared/lib/cn";

const linkClasses = "flex h-11 items-center rounded-control px-3 text-sm font-medium transition-colors hover:bg-muted";

/**
 * Shown until the current path is known (pages whose URL is only known at
 * request time, such as shared maps). Same links, nothing marked active.
 */
export function SiteNavFallback() {
  return (
    <nav aria-label="Main">
      <ul className="hidden items-center gap-1 md:flex">
        {NAV_ITEMS.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className={cn(linkClasses, "text-muted-foreground")}>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
      <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" disabled>
        <Menu className="size-5" aria-hidden />
      </Button>
    </nav>
  );
}

/** Inline links from md up; a disclosure menu below md. Reads the URL, so render it inside <Suspense>. */
export function SiteNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Close the mobile menu after navigation. Adjusting state during render
  // (rather than in an effect) avoids a flash of the open menu.
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const links = NAV_ITEMS.map((item) => {
    const active = isActivePath(pathname, item.href);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={active ? "page" : undefined}
          className={cn(linkClasses, active ? "text-primary" : "text-muted-foreground")}
        >
          {item.label}
        </Link>
      </li>
    );
  });

  return (
    <nav aria-label="Main">
      <ul className="hidden items-center gap-1 md:flex">{links}</ul>

      <Button
        ref={buttonRef}
        variant="ghost"
        size="icon"
        className="md:hidden"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
      </Button>

      <ul
        id={menuId}
        hidden={!open}
        className="absolute inset-x-0 top-full z-50 flex flex-col gap-1 border-b border-border bg-surface p-4 shadow-card md:hidden"
      >
        {links}
      </ul>
    </nav>
  );
}
