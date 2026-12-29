import { PageShell } from "@/shared/components/layout/page-shell";
import { ButtonLink } from "@/shared/components/ui/button";

export default function NotFound() {
  return (
    <PageShell className="flex flex-col items-start gap-4">
      <h1 className="text-2xl font-bold md:text-3xl">Page not found</h1>
      <p className="max-w-xl text-muted-foreground">
        That page or trip doesn&apos;t exist. Trip IDs look like <span className="font-mono">KA-02</span>.
      </p>
      <div className="flex flex-col gap-3 md:flex-row">
        <ButtonLink href="/trips">Browse all trips</ButtonLink>
        <ButtonLink href="/map" variant="secondary">
          Open the trip map
        </ButtonLink>
      </div>
    </PageShell>
  );
}
