"use client";

import { useMutation } from "@tanstack/react-query";
import { Copy, Download, ExternalLink, Link2, RefreshCw, Share2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";

import {
  HandleSchema,
  PublicNameSchema,
  SHARE_IMAGE_SIZES,
  type ShareImageFormat,
  type SharingSettings,
  type UpdateSharingInput,
} from "@/features/sharing/schemas/sharing";
import {
  disableShareLink,
  rotateShareLink,
  shareImageUrl,
  updateSharing,
} from "@/features/sharing/services/sharing-api";
import { Button, buttonClasses } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";
import { ApiClientError } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/cn";

type SharingSettingsFormProps = { initialSettings: SharingSettings; appUrl: string; accountName: string };

const fieldClasses = "h-11 w-full rounded-control border border-border bg-surface px-3 text-base md:text-sm";

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Couldn't copy. Select the link and copy it yourself.");
  }
}

/** The owner's sharing controls: public profile, private link and Instagram images. */
export function SharingSettingsForm({ initialSettings, appUrl, accountName }: SharingSettingsFormProps) {
  const [settings, setSettings] = useState(initialSettings);
  // Bumped after every change so the image previews re-render with the new settings.
  const [imageVersion, setImageVersion] = useState(0);
  const applied = (next: SharingSettings) => {
    setSettings(next);
    setImageVersion((v) => v + 1);
  };

  return (
    <div className="flex flex-col gap-6">
      <ProfileSection settings={settings} appUrl={appUrl} accountName={accountName} onSaved={applied} />
      <PrivateLinkSection settings={settings} appUrl={appUrl} onChanged={applied} />
      <ImagesSection version={imageVersion} />
    </div>
  );
}

function ProfileSection({
  settings,
  appUrl,
  accountName,
  onSaved,
}: {
  settings: SharingSettings;
  appUrl: string;
  accountName: string;
  onSaved: (settings: SharingSettings) => void;
}) {
  const ids = { handle: useId(), name: useId(), handleError: useId(), nameError: useId() };
  const [profilePublic, setProfilePublic] = useState(settings.profilePublic);
  const [handle, setHandle] = useState(settings.handle ?? "");
  const [publicName, setPublicName] = useState(settings.publicName ?? "");
  const [showPhoto, setShowPhoto] = useState(settings.showPhoto);
  const [showTrips, setShowTrips] = useState(settings.showTrips);
  const [errors, setErrors] = useState<{ handle?: string; publicName?: string }>({});

  const save = useMutation({
    mutationFn: updateSharing,
    onSuccess: (next) => {
      onSaved(next);
      // Reflect what the server stored (e.g. clearing the username also turns the profile off).
      setProfilePublic(next.profilePublic);
      setHandle(next.handle ?? "");
      setErrors({});
      toast.success(next.profilePublic ? "Your map is public" : "Sharing settings saved");
    },
    onError: (error) => {
      if (error instanceof ApiClientError && error.code === "conflict") setErrors({ handle: error.message });
      else toast.error("Couldn't save", { description: error.message });
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending) return;
    // Validate on the client for quick feedback; the server validates again.
    const nextErrors: typeof errors = {};
    const parsedHandle = handle.trim() ? HandleSchema.safeParse(handle) : null;
    if (parsedHandle && !parsedHandle.success) nextErrors.handle = parsedHandle.error.issues[0]?.message;
    if (profilePublic && !handle.trim()) nextErrors.handle = "Choose a username to make your map public";
    const parsedName = publicName.trim() ? PublicNameSchema.safeParse(publicName) : null;
    if (parsedName && !parsedName.success) nextErrors.publicName = parsedName.error.issues[0]?.message;
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const patch: UpdateSharingInput = {
      profilePublic,
      handle: parsedHandle?.success ? parsedHandle.data : null,
      publicName: parsedName?.success ? parsedName.data : null,
      showPhoto,
      showTrips,
    };
    save.mutate(patch);
  };

  const profileUrl = settings.profilePublic && settings.handle ? `${appUrl}/u/${settings.handle}` : null;

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
        <div>
          <h2 className="text-lg font-semibold">Public profile</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            A page anyone can open, with your map, progress, name, photo and trips. Good for an Instagram bio.
          </p>
        </div>

        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
          <input
            type="checkbox"
            checked={profilePublic}
            onChange={(event) => setProfilePublic(event.target.checked)}
            className="size-5 accent-primary"
          />
          Make my map public
        </label>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.handle} className="text-sm font-medium">
              Username
            </label>
            <div className="flex items-center rounded-control border border-border bg-surface pl-3 has-focus-visible:outline-2 has-focus-visible:outline-ring">
              <span className="shrink-0 text-sm text-muted-foreground">/u/</span>
              <input
                id={ids.handle}
                value={handle}
                onChange={(event) => setHandle(event.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={20}
                placeholder="your_name"
                aria-invalid={errors.handle ? true : undefined}
                aria-describedby={errors.handle ? ids.handleError : undefined}
                className="h-11 min-w-0 flex-1 bg-transparent px-1 text-base outline-none md:text-sm"
              />
            </div>
            {errors.handle ? (
              <p id={ids.handleError} role="alert" className="text-sm text-danger">
                {errors.handle}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">3–20 letters, numbers or underscores.</p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.name} className="text-sm font-medium">
              Display name
            </label>
            <input
              id={ids.name}
              value={publicName}
              onChange={(event) => setPublicName(event.target.value)}
              maxLength={60}
              placeholder={accountName}
              aria-invalid={errors.publicName ? true : undefined}
              aria-describedby={errors.publicName ? ids.nameError : undefined}
              className={fieldClasses}
            />
            {errors.publicName ? (
              <p id={ids.nameError} role="alert" className="text-sm text-danger">
                {errors.publicName}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Leave empty to use your Google name.</p>
            )}
          </div>
        </div>

        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">Also show</legend>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={showPhoto}
              onChange={(event) => setShowPhoto(event.target.checked)}
              className="size-5 accent-primary"
            />
            My Google profile photo
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={showTrips}
              onChange={(event) => setShowTrips(event.target.checked)}
              className="size-5 accent-primary"
            />
            The list of trips I&apos;ve done, with dates
          </label>
          <p className="text-sm text-muted-foreground">
            These also apply to your private link. Your email is never shown.
          </p>
        </fieldset>

        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
          {profileUrl ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 truncate font-medium">{profileUrl.replace(/^https?:\/\//, "")}</span>
              <Button variant="secondary" onClick={() => copy(profileUrl, "Profile link")}>
                <Copy className="size-4" aria-hidden /> Copy
              </Button>
              <a href={profileUrl} target="_blank" rel="noreferrer" className={buttonClasses({ variant: "ghost" })}>
                <ExternalLink className="size-4" aria-hidden /> Open
              </a>
            </div>
          ) : null}
        </div>
      </form>
    </Card>
  );
}

function PrivateLinkSection({
  settings,
  appUrl,
  onChanged,
}: {
  settings: SharingSettings;
  appUrl: string;
  onChanged: (settings: SharingSettings) => void;
}) {
  const rotate = useMutation({
    mutationFn: rotateShareLink,
    onSuccess: (next) => {
      onChanged(next);
      toast.success(settings.shareToken ? "New link created. The old one no longer works." : "Private link created");
    },
    onError: (error) => toast.error("Couldn't create the link", { description: error.message }),
  });
  const disable = useMutation({
    mutationFn: disableShareLink,
    onSuccess: (next) => {
      onChanged(next);
      toast.success("Private link turned off");
    },
    onError: (error) => toast.error("Couldn't turn the link off", { description: error.message }),
  });
  const busy = rotate.isPending || disable.isPending;
  const link = settings.shareToken ? `${appUrl}/s/${settings.shareToken}` : null;

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Link2 className="size-5 text-primary" aria-hidden /> Private link
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Only people you send it to can open it, even if your profile isn&apos;t public. Make a new link at any time to
          cut off the old one.
        </p>
      </div>

      {link ? (
        <>
          <div className="flex min-w-0 items-center gap-2 rounded-control bg-muted px-3 py-2">
            <code className="min-w-0 flex-1 truncate text-sm">{link}</code>
            <Button variant="secondary" onClick={() => copy(link, "Private link")} aria-label="Copy private link">
              <Copy className="size-4" aria-hidden />
            </Button>
          </div>
          <div className="flex flex-col gap-2 md:flex-row">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Make a new link? Anyone with the current link will lose access.")) rotate.mutate();
              }}
            >
              <RefreshCw className="size-4" aria-hidden /> Make a new link
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => disable.mutate()}>
              Turn off private link
            </Button>
          </div>
        </>
      ) : (
        <div>
          <Button disabled={busy} onClick={() => rotate.mutate()}>
            {rotate.isPending ? "Creating…" : "Create private link"}
          </Button>
        </div>
      )}
    </Card>
  );
}

const FORMATS = Object.entries(SHARE_IMAGE_SIZES) as [ShareImageFormat, (typeof SHARE_IMAGE_SIZES)[ShareImageFormat]][];

function ImagesSection({ version }: { version: number }) {
  const [sharing, setSharing] = useState<ShareImageFormat | null>(null);

  /** On phones, hand the PNG straight to the share sheet (so it can go to Instagram); otherwise download it. */
  const share = async (format: ShareImageFormat) => {
    setSharing(format);
    try {
      const response = await fetch(shareImageUrl(format, version), { cache: "no-store" });
      if (!response.ok) throw new Error("Couldn't create the image");
      const file = new File([await response.blob()], `fillindia-${format}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "My FillIndia map" });
      } else {
        const url = URL.createObjectURL(file);
        const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      // The user closing the share sheet is not an error.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        toast.error(error instanceof Error ? error.message : "Couldn't share the image");
      }
    } finally {
      setSharing(null);
    }
  };

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Share2 className="size-5 text-primary" aria-hidden /> Images for Instagram
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your map, progress and (if public) your profile link, sized for Instagram. On your phone, Share opens the
          share sheet so you can post it straight away.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {FORMATS.map(([format, size]) => (
          <li key={format} className="flex flex-col gap-3">
            <div
              className="overflow-hidden rounded-card border border-border bg-muted"
              style={{ aspectRatio: `${size.width} / ${size.height}` }}
            >
              {/* A preview of a generated PNG; next/image would re-optimise it for no gain. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={shareImageUrl(format, version)}
                alt={`${size.label} preview of your map`}
                loading="lazy"
                className="block h-full w-full object-cover"
              />
            </div>
            <p className="text-sm font-medium">
              {size.label}{" "}
              <span className="font-normal text-muted-foreground">
                {size.width}×{size.height}
              </span>
            </p>
            <div className="flex gap-2">
              <Button className="flex-1" disabled={sharing !== null} onClick={() => share(format)}>
                <Share2 className="size-4" aria-hidden /> {sharing === format ? "Preparing…" : "Share"}
              </Button>
              <a
                href={shareImageUrl(format, version, true)}
                download
                className={cn(buttonClasses({ variant: "secondary" }), "flex-1")}
              >
                <Download className="size-4" aria-hidden /> Download
              </a>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
