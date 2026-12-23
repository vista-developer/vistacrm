"use client";

import { useId, useRef, useState, useSyncExternalStore } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Camera01Icon,
  Folder01Icon,
  Upload01Icon,
} from "@hugeicons/core-free-icons";
import { DeleteFileDialog } from "@/components/files/DeleteFileDialog";
import { FilePreviewDialog } from "@/components/files/FilePreviewDialog";
import { FileRow } from "@/components/files/FileRow";
import { useFilePicker } from "@/components/files/RecordFileDrop";
import { RenameFileDialog } from "@/components/files/RenameFileDialog";
import { UploadRow } from "@/components/files/UploadRow";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { checkFile } from "@/lib/attachments";
import type { RecordFile } from "@/types";

const COARSE = "(pointer: coarse)";

function subscribeCoarse(onChange: () => void) {
  const query = window.matchMedia(COARSE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True on a touch screen, where "Take photo" makes sense and "drop files" does not. */
function useCoarsePointer() {
  return useSyncExternalStore(
    subscribeCoarse,
    () => window.matchMedia(COARSE).matches,
    () => false,
  );
}

/**
 * The Files card of a record: its own files and, on a company or contact, those of the records
 * that belong to it (each with a link to where it was added). Lives inside `RecordFileDrop`, which
 * holds the list, the upload queue and the file inputs.
 */
export function RecordFiles() {
  const picker = useFilePicker();
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const [renaming, setRenaming] = useState<RecordFile | null>(null);
  const [deleting, setDeleting] = useState<RecordFile | null>(null);
  const [note, setNote] = useState("");
  const coarse = useCoarsePointer();
  if (!picker) return null;
  const { files, choose, takePhoto } = picker;
  const here = { entity: files.entity, id: files.id };

  function focusRow(fileId: string) {
    requestAnimationFrame(() =>
      (rows.current.get(fileId) ?? heading.current)?.focus(),
    );
  }

  function closeRename(renamed: boolean) {
    const file = renaming;
    setRenaming(null);
    if (!file) return;
    if (renamed) setNote("File renamed");
    focusRow(file.id);
  }

  function closeDelete(deleted: boolean) {
    const file = deleting;
    setDeleting(null);
    if (!file) return;
    if (!deleted) {
      focusRow(file.id);
      return;
    }
    setNote("File deleted");
    // Focus moves to the row that takes its place, or to the heading when it was the last.
    const index = files.items.findIndex((item) => item.id === file.id);
    const next = files.items[index + 1] ?? files.items[index - 1];
    if (next) focusRow(next.id);
    else requestAnimationFrame(() => heading.current?.focus());
  }

  const empty =
    !files.isLoading &&
    !files.isError &&
    files.items.length === 0 &&
    files.uploads.length === 0;

  return (
    <ContentSurface aria-labelledby={headingId} className="min-w-0">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h2
          id={headingId}
          ref={heading}
          tabIndex={-1}
          className="text-lg font-semibold tracking-tight outline-none"
        >
          Files
        </h2>
        {files.canUpload &&
          (coarse ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="max-md:h-11"
                  />
                }
              >
                <HugeiconsIcon icon={Upload01Icon} data-icon="inline-start" />
                Upload
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={takePhoto}>
                  <HugeiconsIcon icon={Camera01Icon} />
                  Take photo
                </DropdownMenuItem>
                <DropdownMenuItem onClick={choose}>
                  <HugeiconsIcon icon={Folder01Icon} />
                  Choose files
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="max-md:h-11"
              onClick={choose}
            >
              <HugeiconsIcon icon={Upload01Icon} data-icon="inline-start" />
              Upload
            </Button>
          ))}
      </div>
      <div className="sr-only" role="status">
        {files.status}
      </div>
      <div className="sr-only" role="status">
        {note}
      </div>
      {files.openError && (
        <Alert variant="destructive" className="mt-3">
          <AlertDescription>{files.openError}</AlertDescription>
        </Alert>
      )}
      {files.isError && (
        <div className="mt-3 flex flex-wrap items-start gap-2">
          <Alert variant="destructive">
            <AlertDescription>Files could not be loaded</AlertDescription>
          </Alert>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="max-md:h-11"
            disabled={files.isFetching}
            onClick={files.refetch}
          >
            Retry
          </Button>
        </div>
      )}
      {files.isLoading && (
        <Skeleton className="mt-3 h-12 w-full" aria-label="Loading files" />
      )}
      {empty && (
        <div className="mt-3 text-sm text-muted-foreground">
          <p>No files yet</p>
          {files.canUpload && !coarse && <p>Drop files here or use Upload</p>}
        </div>
      )}
      {(files.uploads.length > 0 || files.items.length > 0) && (
        <ul className="mt-2 divide-y divide-border/60">
          {files.uploads.map((item) => (
            <UploadRow
              key={item.id}
              item={item}
              // A file of the wrong type or size stays wrong: there is nothing to try again.
              canRetry={files.canUpload && !checkFile(item.file)}
              onRetry={() => files.retry(item)}
              onRemove={() => files.removeUpload(item)}
            />
          ))}
          {files.items.map((file) => (
            <FileRow
              key={file.id}
              file={file}
              here={here}
              opening={files.openingId === file.id}
              onOpen={(download) => void files.open(file, download)}
              onRename={() => {
                // Cleared so the same words are announced again.
                setNote("");
                setRenaming(file);
              }}
              onDelete={() => {
                setNote("");
                setDeleting(file);
              }}
              openRef={(node) => {
                if (node) rows.current.set(file.id, node);
                else rows.current.delete(file.id);
              }}
            />
          ))}
        </ul>
      )}
      {files.canShowMore && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-3 max-md:h-11"
          disabled={files.isFetching}
          onClick={files.showMore}
        >
          Show more
        </Button>
      )}
      {files.pages > 1 && (
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            Page {files.page} of {files.pages}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-md:h-11"
              disabled={files.isFetching || files.page <= 1}
              onClick={() => files.goToPage(files.page - 1)}
            >
              Newer
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-md:h-11"
              disabled={files.isFetching || files.page >= files.pages}
              onClick={() => files.goToPage(files.page + 1)}
            >
              Older
            </Button>
          </div>
        </div>
      )}
      <FilePreviewDialog
        preview={files.preview}
        onClose={files.closePreview}
        onDownload={files.downloadPreview}
      />
      <RenameFileDialog file={renaming} onClose={closeRename} />
      <DeleteFileDialog file={deleting} onClose={closeDelete} />
    </ContentSurface>
  );
}
