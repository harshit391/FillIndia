import { MapPinned } from "lucide-react";
import Link from "next/link";

import { SiteNav } from "@/shared/components/layout/site-nav";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur">
      <div className="relative mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 md:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2 rounded-control text-lg font-bold">
          <MapPinned className="size-6 text-primary" aria-hidden />
          FillIndia
        </Link>
        <SiteNav />
      </div>
    </header>
  );
}
