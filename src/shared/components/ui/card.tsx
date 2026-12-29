import type { ComponentProps } from "react";

import { cn } from "@/shared/lib/cn";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div className={cn("rounded-card border border-border bg-surface p-4 shadow-card md:p-6", className)} {...props} />
  );
}
