"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { checkFile, FILE_SIZE_MESSAGE } from "@/lib/attachments";
import { isApiError } from "@/lib/api-error";
import { clickDownload, downloadObjectUrl } from "@/lib/download";
import { registerUploadProgress } from "@/lib/upload-fetch";
import { useAppDispatch } from "@/store";
import {
  attachmentsApi,
  useListFilesQuery,
  type FileTarget,
} from "@/store/api/attachmentsApi";
import type { RecordFile } from "@/types";

export const FILES_PAGE = 10;
/** The most the server answers at once. "Show more" grows to this; a longer list has pages. */
const FILES_LIMIT_MAX = 100;
const STOPPED_MESSAGE = "Upload stopped. Try again.";

export type UploadItem = {
  id: number;
  /** The record it is being added to, fixed when it was chosen. */
  target: FileTarget;
  file: File;
  state: "queued" | "sending" | "failed";
  percent: number;
  error?: string;
};

export type FilePreview = { file: RecordFile; url: string };

function uploadMessage(error: unknown) {
  if (!isApiError(error)) return "Upload failed. Try again.";
  if (error.status === 413) return FILE_SIZE_MESSAGE;
  return (
    error.fieldErrors?.file?.[0] ??
    (error.status === 0 ? "Connection lost. Try again." : error.message)
  );
}

/**
 * Everything about the files of one record: the list (paged by "Show more"), the upload queue and
 * opening a file. Held by the page, not by the Overview, so uploads keep going while the Activity
 * tab is open. Leaving the page for good (or the router hiding it) stops the upload that is
 * running and keeps the others as "Try again", because their `File` objects are still here.
 */
export function useRecordFiles({
  entity,
  id,
  canUpload,
}: FileTarget & { canUpload: boolean }) {
  const dispatch = useAppDispatch();
  const recordKey = `${entity}:${id}`;
  const [shownState, setShownState] = useState({
    key: recordKey,
    shown: FILES_PAGE,
    page: 1,
  });
  const { shown, page } =
    shownState.key === recordKey ? shownState : { shown: FILES_PAGE, page: 1 };
  const first = useListFilesQuery(
    { entity, id, page, limit: shown },
    { refetchOnMountOrArgChange: true },
  );
  const items = first.data?.items ?? [];
  const total = first.data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / shown));
  // The last file of the last page was deleted: go back to a page that exists.
  if (page > lastPage && first.currentData) {
    setShownState({ key: recordKey, shown, page: lastPage });
  }

  const [allUploads, setUploads] = useState<UploadItem[]>([]);
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState("");
  const [status, setStatus] = useState("");
  const visible = useRef(false);
  const request = useRef(0);
  const fileId = useRef(0);
  const queue = useRef<UploadItem[]>([]);
  const active = useRef(false);
  const current = useRef<{ id: number; abort: () => void } | null>(null);
  const cancelled = useRef(new Set<number>());
  const previewUrl = useRef<string | null>(null);

  const closePreview = useCallback(() => {
    request.current++;
    setOpeningId(null);
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    setPreview(null);
  }, []);

  useEffect(() => {
    visible.current = true;
    // A file dropped beside the drop area must not make the browser leave the page.
    const protect = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    window.addEventListener("dragover", protect);
    window.addEventListener("drop", protect);
    return () => {
      window.removeEventListener("dragover", protect);
      window.removeEventListener("drop", protect);
      visible.current = false;
      const waiting = new Set(queue.current.map((item) => item.id));
      if (current.current) waiting.add(current.current.id);
      queue.current = [];
      current.current?.abort();
      setUploads((all) =>
        all.map((item) =>
          waiting.has(item.id)
            ? {
                ...item,
                state: "failed",
                percent: 0,
                error: STOPPED_MESSAGE,
              }
            : item,
        ),
      );
      closePreview();
    };
  }, [closePreview, recordKey]);

  const patch = useCallback((itemId: number, change: Partial<UploadItem>) => {
    setUploads((all) =>
      all.map((item) => (item.id === itemId ? { ...item, ...change } : item)),
    );
  }, []);

  const processQueue = useCallback(async () => {
    if (active.current) return;
    active.current = true;
    let added = 0;
    let failed = 0;
    try {
      while (visible.current && queue.current.length > 0) {
        const next = queue.current.shift()!;
        if (cancelled.current.has(next.id)) continue;
        patch(next.id, { state: "sending", percent: 0, error: undefined });
        let lastPercent = 0;
        const progress = registerUploadProgress((loaded, size) => {
          const percent =
            size > 0 ? Math.min(100, Math.floor((loaded / size) * 100)) : 0;
          if (percent === lastPercent) return;
          lastPercent = percent;
          patch(next.id, { percent });
        });
        const call = dispatch(
          attachmentsApi.endpoints.uploadFile.initiate(
            { ...next.target, file: next.file, progressKey: progress.key },
            { track: false },
          ),
        );
        current.current = { id: next.id, abort: () => call.abort() };
        try {
          await call.unwrap();
          added++;
          setUploads((all) => all.filter((item) => item.id !== next.id));
        } catch (error) {
          // A stopped request refreshes nothing by itself, and the server may still have saved it.
          if (cancelled.current.has(next.id) || !visible.current)
            dispatch(
              attachmentsApi.util.invalidateTags(["Attachment", "Activity"]),
            );
          if (cancelled.current.has(next.id)) {
            setUploads((all) => all.filter((item) => item.id !== next.id));
          } else {
            failed++;
            patch(next.id, {
              state: "failed",
              percent: 0,
              error: visible.current ? uploadMessage(error) : STOPPED_MESSAGE,
            });
          }
        } finally {
          progress.release();
          cancelled.current.delete(next.id);
          current.current = null;
        }
      }
    } finally {
      active.current = false;
    }
    if (!visible.current) return;
    if (failed > 0)
      setStatus(
        `${added} of ${added + failed} files uploaded, ${failed} could not be uploaded`,
      );
    else if (added > 0)
      setStatus(added === 1 ? "File uploaded" : `${added} files uploaded`);
    else setStatus("");
  }, [dispatch, patch]);

  const enqueue = useCallback(
    (chosen: UploadItem[]) => {
      if (!canUpload || !visible.current || chosen.length === 0) return;
      const accepted = chosen.map((item): UploadItem => {
        const error = checkFile(item.file);
        if (error) return { ...item, state: "failed", percent: 0, error };
        const next: UploadItem = {
          ...item,
          state: "queued",
          percent: 0,
          error: undefined,
        };
        queue.current.push(next);
        return next;
      });
      const replace = new Set(chosen.map((item) => item.id));
      setUploads((all) => [
        ...all.filter((item) => !replace.has(item.id)),
        ...accepted,
      ]);
      if (!active.current) {
        const sendable = accepted.filter((item) => item.state === "queued");
        if (sendable.length > 0)
          setStatus(
            sendable.length === 1
              ? `Uploading ${sendable[0].file.name}`
              : `Uploading ${sendable.length} files`,
          );
      }
      void processQueue();
    },
    [canUpload, processQueue],
  );

  async function open(file: RecordFile, download = false) {
    closePreview();
    const ticket = request.current;
    setOpeningId(file.id);
    setOpenError("");
    try {
      const url = await dispatch(
        attachmentsApi.endpoints.openFile.initiate(
          { entity: file.home.entity, id: file.home.id, fileId: file.id },
          { track: false },
        ),
      ).unwrap();
      if (!visible.current || request.current !== ticket) {
        URL.revokeObjectURL(url);
        return;
      }
      if (
        download ||
        !file.previewable ||
        (file.contentType === "application/pdf" &&
          (!window.matchMedia("(min-width: 768px)").matches ||
            window.matchMedia("(pointer: coarse)").matches))
      ) {
        try {
          downloadObjectUrl(url, file.fileName);
        } catch (error) {
          URL.revokeObjectURL(url);
          throw error;
        }
      } else {
        previewUrl.current = url;
        setPreview({ file, url });
      }
    } catch (error) {
      if (visible.current && request.current === ticket) {
        setOpenError(
          isApiError(error)
            ? error.message
            : "Could not open the file. Try again.",
        );
        // The file may be gone or the access lost: show what is true now.
        if (isApiError(error) && (error.status === 404 || error.status === 403))
          dispatch(attachmentsApi.util.invalidateTags(["Attachment"]));
      }
    } finally {
      if (visible.current && request.current === ticket) setOpeningId(null);
    }
  }

  /** Downloads the file that is open in the preview, from the same object URL. */
  function downloadPreview() {
    if (preview) clickDownload(preview.url, preview.file.fileName);
  }

  return {
    entity,
    id,
    canUpload,
    items,
    total,
    isLoading: !first.data && !first.isError,
    isError: first.isError && !first.data,
    isFetching: first.isFetching,
    refetch: () => void first.refetch(),
    canShowMore: shown < FILES_LIMIT_MAX && total > shown,
    showMore: () =>
      setShownState({
        key: recordKey,
        shown: Math.min(shown + FILES_PAGE, FILES_LIMIT_MAX),
        page: 1,
      }),
    page,
    /** More than one page only once "Show more" has reached its end. */
    pages: shown < FILES_LIMIT_MAX ? 1 : lastPage,
    goToPage: (next: number) =>
      setShownState({ key: recordKey, shown, page: next }),
    uploads: allUploads.filter(
      (item) => item.target.entity === entity && item.target.id === id,
    ),
    preview,
    openingId,
    openError,
    dismissOpenError: () => setOpenError(""),
    status,
    closePreview,
    open,
    downloadPreview,
    addFiles: (files: File[]) =>
      enqueue(
        files.map((file) => ({
          id: ++fileId.current,
          target: { entity, id },
          file,
          state: "queued",
          percent: 0,
        })),
      ),
    retry: (item: UploadItem) => enqueue([item]),
    /** Stops a running upload, or removes a waiting or failed one. */
    removeUpload: (item: UploadItem) => {
      if (item.state === "sending") {
        cancelled.current.add(item.id);
        current.current?.abort();
        return;
      }
      queue.current = queue.current.filter((queued) => queued.id !== item.id);
      setUploads((all) => all.filter((upload) => upload.id !== item.id));
    },
  };
}

export type RecordFiles = ReturnType<typeof useRecordFiles>;
