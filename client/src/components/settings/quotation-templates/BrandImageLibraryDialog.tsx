"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Upload01Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { ListPagination } from "@/components/common/ListPagination";
import { BrandImageThumb } from "@/components/settings/quotation-templates/BrandImageThumb";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import { useBrandImageUpload } from "@/hooks/useBrandImageUpload";
import { isApiError } from "@/lib/api-error";
import { BRAND_IMAGES_PAGE_SIZE } from "@/lib/constants";
import { SLOT_BY_KIND, imageSizeText, usageText } from "@/lib/brand-images";
import {
  useDeleteBrandImageMutation,
  useListBrandImagesQuery,
} from "@/store/api/brandImagesApi";
import type { BrandImageItem, BrandImageUploadKind } from "@/types";

/**
 * The company's images of one kind: upload a new one, use one, or delete one nobody uses. The
 * body is mounted only while open, so paging and messages start fresh each time.
 */
export function BrandImageLibraryDialog({
  kind,
  open,
  currentId,
  onClose,
  onChoose,
}: {
  kind: BrandImageUploadKind;
  open: boolean;
  /** The image the slot holds now, marked in the grid. */
  currentId: string | null;
  onClose: () => void;
  onChoose: (image: BrandImageItem) => void;
}) {
  const info = SLOT_BY_KIND[kind];
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <ScrollDialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{info.label} library</DialogTitle>
          <DialogDescription>
            {info.hint}. An image can be deleted only while no template or
            quotation uses it.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <LibraryBody
            kind={kind}
            currentId={currentId}
            onChoose={(image) => {
              onChoose(image);
              onClose();
            }}
          />
        ) : null}
      </ScrollDialogContent>
    </Dialog>
  );
}

function LibraryBody({
  kind,
  currentId,
  onChoose,
}: {
  kind: BrandImageUploadKind;
  currentId: string | null;
  onChoose: (image: BrandImageItem) => void;
}) {
  const [page, setPage] = useState(1);
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListBrandImagesQuery({ kind, page, limit: BRAND_IMAGES_PAGE_SIZE });
  const { upload, uploading, percent, error } = useBrandImageUpload(kind);
  const inputRef = useRef<HTMLInputElement>(null);
  const [toDelete, setToDelete] = useState<BrandImageItem | null>(null);
  const [remove, { isLoading: deleting }] = useDeleteBrandImageMutation();
  const [deleteError, setDeleteError] = useState("");

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const image = await upload(file);
    if (image) {
      toast.success("Image uploaded");
      onChoose(image);
    }
  }

  async function confirmDelete() {
    if (!toDelete || deleting) return;
    setDeleteError("");
    try {
      await remove(toDelete.id).unwrap();
      toast.success("Image deleted");
      setToDelete(null);
    } catch (failure) {
      setDeleteError(
        isApiError(failure)
          ? failure.message
          : "The image could not be deleted. Try again.",
      );
    }
  }

  const shown = currentData ?? data;
  const pastEnd = Boolean(shown && shown.items.length === 0 && shown.total > 0 && page > 1);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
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
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          <HugeiconsIcon
            icon={Upload01Icon}
            strokeWidth={2}
            data-icon="inline-start"
          />
          Upload new
        </Button>
        {uploading ? (
          <Progress value={percent} className="max-w-xs">
            <ProgressLabel>Uploading</ProgressLabel>
            <ProgressValue />
          </Progress>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading images"
          className="grid gap-3 sm:grid-cols-3"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      ) : isError && !shown ? (
        <div className="flex flex-col items-start gap-3">
          <Alert variant="destructive">
            <AlertTitle>The images could not be loaded</AlertTitle>
            <AlertDescription>Something went wrong. Try again.</AlertDescription>
          </Alert>
          <Button
            type="button"
            variant="secondary"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </div>
      ) : shown && shown.total === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">No images yet</p>
      ) : shown ? (
        <>
          {pastEnd ? (
            <Button type="button" variant="secondary" onClick={() => setPage(1)}>
              Back to the first page
            </Button>
          ) : null}
          <ul className="grid gap-3 sm:grid-cols-3">
            {shown.items.map((image) => (
              <li key={image.id} className="grid content-start gap-2 rounded-md border p-2">
                <BrandImageThumb
                  id={image.id}
                  alt={image.name}
                  className="h-28 w-full"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{image.name}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {imageSizeText(image)}
                  </p>
                  {!image.canDelete ? (
                    <p className="text-xs text-muted-foreground">
                      {usageText(image.usage)}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={image.id === currentId ? "secondary" : "default"}
                    onClick={() => onChoose(image)}
                  >
                    {image.id === currentId ? "In use here" : "Use this image"}
                  </Button>
                  {image.canDelete ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      aria-label={`Delete ${image.name}`}
                      onClick={() => {
                        setDeleteError("");
                        setToDelete(image);
                      }}
                    >
                      Delete
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {shown.total > shown.limit ? (
            <ListPagination
              page={shown.page}
              limit={shown.limit}
              total={shown.total}
              isFetching={isFetching}
              onPageChange={setPage}
            />
          ) : null}
        </>
      ) : null}

      <AlertDialog
        open={toDelete !== null}
        onOpenChange={(next) => {
          if (!next && !deleting) setToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this image?</AlertDialogTitle>
            <AlertDialogDescription>
              This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div aria-live="polite">
            {deleteError ? (
              <Alert variant="destructive">
                <AlertDescription>{deleteError}</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={() => void confirmDelete()}
            >
              {deleting ? "Deleting…" : "Delete image"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
