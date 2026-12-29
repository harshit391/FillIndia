import Image from "next/image";
import Link from "next/link";

import { UserMenu } from "@/features/auth/components/user-menu";
import { Suspense } from "react";

import { SiteNav, SiteNavFallback } from "@/shared/components/layout/site-nav";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur">
      <div className="relative mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 md:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2 rounded-control text-lg font-bold">
          {/* Decorative: the link text already says "FillIndia". */}
          <Image
            src="/brand/fillindia-mark.svg"
            alt=""
            width={32}
            height={32}
            priority
            unoptimized
            className="size-8"
          />
          FillIndia
        </Link>
        <div className="flex items-center gap-1 md:gap-3">
          {/* The nav highlights the current page, which on some routes is only known at request time. */}
          <Suspense fallback={<SiteNavFallback />}>
            <SiteNav />
          </Suspense>
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
