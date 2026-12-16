"use client";

import { useEffect, useId, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon, Upload01Icon } from "@hugeicons/core-free-icons";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { FilePreviewDialog } from "@/components/leads/FilePreviewDialog";
import type { useLeadFiles } from "@/hooks/useLeadFiles";
import { fileKind, formatBytes } from "@/lib/attachments";
import { isApiError } from "@/lib/api-error";
import { relativeTime } from "@/lib/relative-time";
import { useDeleteLeadAttachmentMutation } from "@/store/api/leadAttachmentsApi";
import type { LeadAttachment } from "@/types";

export function LeadFiles({
  leadId,
  files,
  onUpload,
  embedded = false,
}: {
  leadId: string;
  files: ReturnType<typeof useLeadFiles>;
  onUpload?: () => void;
  embedded?: boolean;
}) {
  const headingId = useId();
  const [target, setTarget] = useState<LeadAttachment | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [status, setStatus] = useState("");
  const [remove, { isLoading: deleting }] = useDeleteLeadAttachmentMutation();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => setTarget(null), []);

  async function deleteFile() {
    if (!target || deleting) return;
    setDeleteError("");
    try {
      await remove({ leadId, id: target.id }).unwrap();
      files.deleted(target.id);
      setStatus(`${target.fileName} deleted`);
      setTarget(null);
      requestAnimationFrame(() => heading.current?.focus());
    } catch (error) {
      setDeleteError(
        isApiError(error)
          ? error.message
          : "Could not delete the file. Try again.",
      );
    }
  }

  return (
    <ContentSurface
      aria-labelledby={headingId}
      className={
        embedded ? "min-w-0 rounded-none p-0 ring-0 sm:p-0" : "min-w-0"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id={headingId}
          className="text-lg font-semibold tracking-tight"
          ref={heading}
          tabIndex={-1}
        >
          Files
        </h2>
        {onUpload && (
          <Button type="button" size="sm" variant="outline" onClick={onUpload}>
            <HugeiconsIcon icon={Upload01Icon} data-icon="inline-start" />
            Upload
          </Button>
        )}
      </div>
      <div className="sr-only" role="status">
        {files.status || status}
      </div>
      {files.openError && (
        <Alert variant="destructive" className="mt-3">
          <AlertDescription>{files.openError}</AlertDescription>
        </Alert>
      )}
      {files.isError ? (
        <div className="mt-3 space-y-2">
          <Alert variant="destructive">
            <AlertDescription>Could not load files.</AlertDescription>
          </Alert>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void files.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : !files.data ? (
        <Skeleton className="mt-3 h-12 w-full" aria-label="Loading files" />
      ) : (
        files.data.items.length === 0 &&
        files.uploads.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">No files yet</p>
        )
      )}
      <ul className="mt-2 divide-y divide-border/60">
        {files.uploads.map((item) => (
          <li
            key={item.id}
            className="flex items-start justify-between gap-2 py-2.5 text-sm"
          >
            <div className="min-w-0">
              <p className="font-medium wrap-anywhere">{item.file.name}</p>
              {item.error ? (
                <p role="alert" className="text-xs text-destructive">
                  {item.error}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {item.state === "sending"
                    ? "Uploading…"
                    : "Waiting to upload"}
                </p>
              )}
            </div>
            {item.state === "failed" && (
              <div className="flex shrink-0 flex-wrap gap-1">
                {onUpload && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => files.retry(item)}
                    aria-label={`Retry upload of ${item.file.name}`}
                  >
                    Retry
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => files.removeUpload(item.id)}
                  aria-label={`Dismiss upload of ${item.file.name}`}
                >
                  Dismiss
                </Button>
              </div>
            )}
          </li>
        ))}
        {files.data?.items.map((file) => {
          const kind = fileKind(file.fileName, file.contentType);
          return (
            <li key={file.id} className="flex items-start gap-2 py-2.5">
              <HugeiconsIcon
                icon={kind.icon}
                aria-hidden="true"
                className={`mt-0.5 size-5 shrink-0 ${kind.className}`}
              />
              <div className="min-w-0 flex-1">
                <Button
                  type="button"
                  variant="link"
                  className="h-auto justify-start p-0 text-start font-medium whitespace-normal wrap-anywhere"
                  aria-label={`${file.previewable ? "Preview" : "Download"} ${file.fileName}`}
                  aria-busy={files.openingId === file.id}
                  onClick={() => void files.open(file)}
                >
                  {file.fileName}
                </Button>
                <p className="text-xs leading-relaxed wrap-anywhere text-muted-foreground">
                  {formatBytes(file.byteSize)} · {file.uploadedBy.name} ·{" "}
                  <time
                    dateTime={file.createdAt}
                    title={new Date(file.createdAt).toLocaleString()}
                  >
                    {relativeTime(file.createdAt)}
                  </time>
                </p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Actions for ${file.fileName}`}
                    />
                  }
                >
                  <HugeiconsIcon icon={MoreHorizontalIcon} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => void files.open(file, true)}>
                    Download
                  </DropdownMenuItem>
                  {file.actions.delete && (
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => {
                        setDeleteError("");
                        setTarget(file);
                      }}
                    >
                      Delete
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
      </ul>
      <FilePreviewDialog preview={files.preview} onClose={files.closePreview} />
      <AlertDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this file?</AlertDialogTitle>
            <AlertDialogDescription className="wrap-anywhere">
              {target?.fileName} will be permanently deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={() => void deleteFile()}
            >
              {deleting ? "Deleting…" : "Delete file"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ContentSurface>
  );
}
