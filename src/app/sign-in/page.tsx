import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";

import { GoogleSignInButton } from "@/features/auth/components/google-sign-in-button";
import { safeReturnTo, SIGN_IN_ERROR_MESSAGES, SignInErrorSchema } from "@/features/auth/schemas/auth";
import { PageShell } from "@/shared/components/layout/page-shell";
import { Card } from "@/shared/components/ui/card";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false },
};

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <PageShell className="flex items-start justify-center md:items-center">
      <Card className="flex w-full max-w-md flex-col items-center gap-5 text-center md:p-8">
        <Image src="/brand/fillindia-mark.svg" alt="" width={64} height={64} unoptimized className="size-16" />
        <div>
          <h1 className="text-2xl font-bold">Sign in to FillIndia</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Track your trips and colour in your own map of India. Your progress is private to your account.
          </p>
        </div>
        <Suspense fallback={<GoogleSignInButton returnTo="/map" className="w-full" />}>
          <SignInActions searchParams={searchParams} />
        </Suspense>
      </Card>
    </PageShell>
  );
}

async function SignInActions({ searchParams }: { searchParams: PageProps<"/sign-in">["searchParams"] }) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  // Only known error codes are shown; nothing from the URL is echoed back.
  const error = SignInErrorSchema.safeParse(first(params.error));
  const returnTo = safeReturnTo(first(params.returnTo));

  return (
    <div className="flex w-full flex-col gap-3">
      {error.success ? (
        <p role="alert" className="rounded-control border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
          {SIGN_IN_ERROR_MESSAGES[error.data]}
        </p>
      ) : null}
      <GoogleSignInButton returnTo={returnTo} className="w-full" />
    </div>
  );
}
