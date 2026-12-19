"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, Download01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogClose,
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
  preview: {
    file: Pick<RecordFile, "fileName" | "contentType">;
    url: string;
  } | null;
  onClose: () => void;
  onDownload: () => void;
}) {
  // Kept until the dialog has gone, so it does not turn blank while closing.
  const [shown, setShown] = useState(preview);
  if (preview && preview !== shown) setShown(preview);
  const isPdf = shown?.file.contentType === "application/pdf";
  return (
    <Dialog
      open={preview !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className={cn(
          "gap-0 overflow-hidden p-0",
          isPdf
            ? "flex h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col sm:max-w-none md:max-w-4xl"
            : "sm:max-w-3xl",
        )}
      >
        {shown && (
          <>
            <DialogHeader className="shrink-0 px-4 py-3">
              <div className="flex items-center gap-2">
                <DialogTitle className="min-w-0 flex-1 truncate">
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
                <DialogClose
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Close"
                    />
                  }
                >
                  <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                </DialogClose>
              </div>
              <DialogDescription className="sr-only">
                File preview
              </DialogDescription>
            </DialogHeader>
            {isPdf ? (
              <iframe
                title={shown.file.fileName}
                src={`${shown.url}#view=FitH`}
                className="min-h-0 w-full flex-1"
              />
            ) : (
              // The authenticated object URL exists only in this browser until the dialog closes.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={shown.url}
                alt={shown.file.fileName}
                className="mx-auto max-h-[70dvh] max-w-full object-contain p-4 pt-0 sm:p-6 sm:pt-0"
              />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
