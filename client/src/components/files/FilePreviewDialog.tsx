"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Download01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { RecordFile } from "@/types";

/**
 * Shows an image or a PDF from an object URL the caller revokes when `onClose` runs. The Download
 * button reuses the same URL.
 */
export function FilePreviewDialog({
  preview,
  onClose,
  onDownload,
}: {
  preview: { file: RecordFile; url: string } | null;
  onClose: () => void;
  onDownload: () => void;
}) {
  // Kept until the dialog has gone, so it does not turn blank while closing.
  const [shown, setShown] = useState(preview);
  if (preview && preview !== shown) setShown(preview);
  return (
    <Dialog
      open={preview !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="gap-4 p-4 sm:max-w-3xl sm:p-6">
        {shown && (
          <>
            <DialogHeader className="pe-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <DialogTitle className="min-w-0 wrap-anywhere">
                  {shown.file.fileName}
                </DialogTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onDownload}
                >
                  <HugeiconsIcon
                    icon={Download01Icon}
                    data-icon="inline-start"
                  />
                  Download
                </Button>
              </div>
              <DialogDescription className="sr-only">
                File preview
              </DialogDescription>
            </DialogHeader>
            {shown.file.contentType === "application/pdf" ? (
              <iframe
                title={shown.file.fileName}
                src={shown.url}
                className="h-[70dvh] w-full rounded-lg"
              />
            ) : (
              // The authenticated object URL exists only in this browser until the dialog closes.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={shown.url}
                alt={shown.file.fileName}
                className="mx-auto max-h-[70dvh] max-w-full object-contain"
              />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
