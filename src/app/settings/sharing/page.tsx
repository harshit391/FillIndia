import type { Metadata } from "next";
import { Suspense } from "react";

import { env } from "@/env";
import { GoogleSignInButton } from "@/features/auth/components/google-sign-in-button";
import { SharingSettingsForm } from "@/features/sharing/components/sharing-settings-form";
import { PageHeader, PageShell } from "@/shared/components/layout/page-shell";
import { Card } from "@/shared/components/ui/card";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { getCurrentUser } from "@/server/auth/session";
import { sharingService, UnknownUserError } from "@/server/services/sharing-service";

export const metadata: Metadata = {
  title: "Share your map",
  robots: { index: false },
};

export default function SharingSettingsPage() {
  return (
    <PageShell>
      <PageHeader
        title="Share your map"
        description="Show friends how much of India you've explored: a public profile, a private link, or an image for Instagram. Nothing is shared until you turn it on."
      />
      <Suspense fallback={<SettingsSkeleton />}>
        <Settings />
      </Suspense>
    </PageShell>
  );
}

async function Settings() {
  const user = await getCurrentUser();
  // A session whose account no longer exists counts as signed out.
  const settings = user
    ? await sharingService.getSettings(user.id).catch((error) => {
        if (error instanceof UnknownUserError) return null;
        throw error;
      })
    : null;
  if (!user || !settings) {
    return (
      <Card className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="text-muted-foreground">Sign in to share your map.</p>
        <GoogleSignInButton returnTo="/settings/sharing" />
      </Card>
    );
  }
  return <SharingSettingsForm initialSettings={settings} appUrl={env.APP_URL} accountName={user.name} />;
}

function SettingsSkeleton() {
  return (
    <div role="status" aria-label="Loading sharing settings" className="flex flex-col gap-6">
      <Skeleton className="h-72 rounded-card" />
      <Skeleton className="h-40 rounded-card" />
      <Skeleton className="h-96 rounded-card" />
    </div>
  );
}
