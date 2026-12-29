"use client";

import { useEffect } from "react";

import { PageShell } from "@/shared/components/layout/page-shell";
import { Button, ButtonLink } from "@/shared/components/ui/button";

export default function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // The server already logged the details; this helps when debugging in the browser.
    console.error(error);
  }, [error]);

  return (
    <PageShell className="flex flex-col items-start gap-4">
      <h1 className="text-2xl font-bold md:text-3xl">Something went wrong</h1>
      <p className="max-w-xl text-muted-foreground">
        We couldn&apos;t load this page. Your saved progress is safe. Please try again in a moment.
      </p>
      <div className="flex flex-col gap-3 md:flex-row">
        <Button onClick={() => retry()}>Try again</Button>
        <ButtonLink href="/" variant="secondary">
          Go to the overview
        </ButtonLink>
      </div>
    </PageShell>
  );
}
