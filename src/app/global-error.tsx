"use client";

import "./globals.css";

/** Last-resort boundary when the root layout itself fails. It must render its own <html>. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en-IN">
      <body className="flex min-h-dvh flex-col items-start justify-center gap-4 p-6">
        <h1 className="text-2xl font-bold">FillIndia is having trouble</h1>
        <p className="text-muted-foreground">Please try again. If it keeps happening, the server may be restarting.</p>
        <button
          type="button"
          onClick={() => retry()}
          className="h-11 rounded-control bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Try again
        </button>
      </body>
    </html>
  );
}
