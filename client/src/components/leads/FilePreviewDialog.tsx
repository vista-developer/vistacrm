"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { LeadAttachment } from "@/types";

export function FilePreviewDialog({
  preview,
  onClose,
}: {
  preview: { attachment: LeadAttachment; url: string } | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={preview !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="gap-4 p-4 sm:max-w-3xl sm:p-6">
        {preview && (
          <>
            <DialogHeader className="pe-8">
              <DialogTitle className="wrap-anywhere">
                {preview.attachment.fileName}
              </DialogTitle>
              <DialogDescription className="sr-only">
                Attachment preview
              </DialogDescription>
            </DialogHeader>
            {preview.attachment.contentType === "application/pdf" ? (
              <iframe
                title={preview.attachment.fileName}
                src={preview.url}
                className="h-[70dvh] w-full rounded-lg"
              />
            ) : (
              // The authenticated object URL exists only in this browser until the dialog closes.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={preview.url}
                alt={preview.attachment.fileName}
                className="mx-auto max-h-[70dvh] max-w-full object-contain"
              />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
