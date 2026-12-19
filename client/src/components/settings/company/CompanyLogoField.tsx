"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import { toast } from "sonner";
import { SettingRow } from "@/components/common/SettingRow";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api-error";
import { COMPANY_LOGO_MAX_BYTES } from "@/lib/constants";
import { registerUploadProgress } from "@/lib/upload-fetch";
import { useAppDispatch } from "@/store";
import {
  settingsApi,
  useCompanyLogoQuery,
  useRemoveCompanyLogoMutation,
} from "@/store/api/settingsApi";
import type { CompanyLogoInfo } from "@/types";

const TYPE_MESSAGE = "Use a PNG or JPEG image";
const SIZE_MESSAGE = "The logo must be 1 MB or smaller";
const ACCEPTED = ["image/png", "image/jpeg"];

/** The first problem with a file before it is sent. The server decides in the end. */
function checkLogo(file: File): string | null {
  if (file.size === 0) return "Choose an image";
  if (!ACCEPTED.includes(file.type) || !/\.(png|jpe?g)$/i.test(file.name))
    return TYPE_MESSAGE;
  if (file.size > COMPANY_LOGO_MAX_BYTES) return SIZE_MESSAGE;
  return null;
}

// A strict-mode remount runs the cleanup of the first mount, so revoking waits a moment and is
// cancelled when the same URL is used again.
const revokeTimers = new Map<string, number>();

function useRevokeLater(url: string | undefined) {
  useEffect(() => {
    if (!url) return;
    const waiting = revokeTimers.get(url);
    if (waiting !== undefined) {
      window.clearTimeout(waiting);
      revokeTimers.delete(url);
    }
    return () => {
      revokeTimers.set(
        url,
        window.setTimeout(() => {
          URL.revokeObjectURL(url);
          revokeTimers.delete(url);
        }, 1000),
      );
    };
  }, [url]);
}

/**
 * The company logo on Settings > Company: a preview, Upload (or Replace) and Remove. It is saved on
 * its own, not with the form's Save. The preview comes from `GET /settings/company/logo` as an
 * object URL that is revoked when it changes or the field goes away. The client checks type and
 * size first for a quick message; the server decides.
 */
export function CompanyLogoField({
  id,
  logo,
}: {
  id: string;
  logo: CompanyLogoInfo | null;
}) {
  const dispatch = useAppDispatch();
  const [remove, { isLoading: removing }] = useRemoveCompanyLogoMutation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const uploading = percent !== null;
  const busy = uploading || removing;

  const preview = useCompanyLogoQuery(logo?.uploadedAt ?? "", {
    skip: !logo,
  });
  useRevokeLater(logo ? preview.currentData : undefined);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // So the same file can be chosen again after a failure.
    event.target.value = "";
    if (!file || busy) return;
    const problem = checkLogo(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setPercent(0);
    const progress = registerUploadProgress((loaded, size) =>
      setPercent(size > 0 ? Math.min(100, Math.floor((loaded / size) * 100)) : 0),
    );
    try {
      await dispatch(
        settingsApi.endpoints.uploadCompanyLogo.initiate(
          { file, progressKey: progress.key },
          { track: false },
        ),
      ).unwrap();
      toast.success("Logo saved");
    } catch (failure) {
      setError(
        isApiError(failure)
          ? (failure.fieldErrors?.file?.[0] ?? failure.message)
          : "The logo could not be saved. Try again.",
      );
    } finally {
      progress.release();
      setPercent(null);
    }
  }

  async function confirmRemove() {
    if (removing) return;
    setError("");
    try {
      await remove().unwrap();
      toast.success("Logo removed");
      setConfirmOpen(false);
    } catch (failure) {
      setConfirmOpen(false);
      setError(
        isApiError(failure)
          ? failure.message
          : "The logo could not be removed. Try again.",
      );
    }
  }

  return (
    <SettingRow
      id={id}
      title="Logo"
      hint="PNG or JPEG, up to 1 MB. Shown at the top of quotations, up to 160 x 60."
    >
      <div className="grid gap-3">
        <div className="flex h-16 w-40 items-center justify-center rounded-md border bg-muted/40">
          {!logo ? (
            <span className="text-sm text-muted-foreground">No logo</span>
          ) : preview.isLoading || (preview.isFetching && !preview.currentData) ? (
            <Skeleton className="h-16 w-40" aria-label="Loading logo" />
          ) : preview.currentData ? (
            <div className="relative size-full">
              <Image
                src={preview.currentData}
                alt="Company logo"
                fill
                unoptimized
                sizes="160px"
                className="object-contain"
              />
            </div>
          ) : (
            <span className="px-2 text-center text-xs text-muted-foreground">
              The logo could not be shown
            </span>
          )}
        </div>
        {logo && preview.isError ? (
          <div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={preview.isFetching}
              onClick={() => void preview.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => void choose(event)}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {logo ? "Replace" : "Upload logo"}
          </Button>
          {logo ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-destructive"
              disabled={busy}
              onClick={() => setConfirmOpen(true)}
            >
              Remove
            </Button>
          ) : null}
        </div>
        {uploading ? (
          <Progress value={percent} className="max-w-xs">
            <ProgressLabel>Uploading</ProgressLabel>
            <ProgressValue />
          </Progress>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(next) => {
          if (!next && !removing) setConfirmOpen(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the logo?</AlertDialogTitle>
            <AlertDialogDescription>
              New quotations will show your company name only. Sent quotations
              keep theirs.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={removing}
              onClick={() => void confirmRemove()}
            >
              {removing ? "Removing…" : "Remove logo"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingRow>
  );
}
