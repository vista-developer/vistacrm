"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  checkFile,
  FILE_LIMIT_MESSAGE,
  FILE_SIZE_MESSAGE,
} from "@/lib/attachments";
import { isApiError } from "@/lib/api-error";
import { ATTACHMENTS_PER_RECORD_MAX } from "@/lib/constants";
import { downloadObjectUrl } from "@/lib/download";
import { useAppDispatch, useAppStore } from "@/store";
import {
  leadAttachmentsApi,
  useListLeadAttachmentsQuery,
} from "@/store/api/leadAttachmentsApi";
import type { LeadAttachment } from "@/types";

type Upload = {
  id: number;
  file: File;
  state: "queued" | "sending" | "failed";
  error?: string;
};
type Preview = { attachment: LeadAttachment; url: string };

function message(error: unknown) {
  if (!isApiError(error)) return "Upload failed. Try again.";
  if (error.status === 413) return FILE_SIZE_MESSAGE;
  return (
    error.fieldErrors?.file?.[0] ??
    (error.status === 0 ? "Connection lost. Try again." : error.message)
  );
}

export function useLeadFiles(leadId: string, canUpload: boolean) {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const query = useListLeadAttachmentsQuery(leadId);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState("");
  const [status, setStatus] = useState("");
  const visible = useRef(false);
  const request = useRef(0);
  const fileId = useRef(0);
  const queue = useRef<Upload[]>([]);
  const active = useRef(false);
  const previewUrl = useRef<string | null>(null);
  const downloads = useRef(new Set<() => void>());

  const closePreview = useCallback(() => {
    request.current++;
    setOpeningId(null);
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    setPreview(null);
  }, []);

  useEffect(() => {
    visible.current = true;
    const pendingDownloads = downloads.current;
    return () => {
      visible.current = false;
      const stopped = new Set(queue.current.map((item) => item.id));
      queue.current = [];
      setUploads((items) =>
        items.map((item) =>
          stopped.has(item.id)
            ? { ...item, state: "failed", error: "Upload paused. Try again." }
            : item,
        ),
      );
      closePreview();
      for (const revoke of pendingDownloads) revoke();
      pendingDownloads.clear();
    };
  }, [closePreview, leadId]);

  const processQueue = useCallback(async () => {
    if (active.current) return;
    active.current = true;
    try {
      while (visible.current && queue.current.length > 0) {
        const next = queue.current.shift()!;
        setUploads((items) =>
          items.map((item) =>
            item.id === next.id ? { ...item, state: "sending" } : item,
          ),
        );
        setStatus(`Uploading ${next.file.name}`);
        try {
          const item = await dispatch(
            leadAttachmentsApi.endpoints.uploadLeadAttachment.initiate(
              { leadId, file: next.file },
              { track: false },
            ),
          ).unwrap();
          dispatch(
            leadAttachmentsApi.util.updateQueryData(
              "listLeadAttachments",
              leadId,
              (data) => {
                if (!data.items.some((existing) => existing.id === item.id)) {
                  data.items.unshift(item);
                  data.total++;
                }
              },
            ),
          );
          setUploads((items) =>
            items.filter((upload) => upload.id !== next.id),
          );
          setStatus(`${next.file.name} uploaded`);
        } catch (error) {
          setUploads((items) =>
            items.map((item) =>
              item.id === next.id
                ? { ...item, state: "failed", error: message(error) }
                : item,
            ),
          );
          setStatus("");
        }
      }
    } finally {
      active.current = false;
    }
  }, [dispatch, leadId]);

  function enqueue(files: Upload[]) {
    if (!canUpload || !visible.current) return;
    const current = leadAttachmentsApi.endpoints.listLeadAttachments.select(
      leadId,
    )(store.getState()).data;
    const ids = new Set(current?.items.map((file) => file.id) ?? []);
    let spots =
      ATTACHMENTS_PER_RECORD_MAX -
      ids.size -
      queue.current.length -
      Number(active.current);
    const accepted = files.map((item): Upload => {
      const error =
        checkFile(item.file) ?? (spots <= 0 ? FILE_LIMIT_MESSAGE : null);
      if (error) return { ...item, state: "failed", error };
      const next = {
        ...item,
        state: "queued",
        error: undefined,
      } satisfies Upload;
      queue.current.push(next);
      spots--;
      return next;
    });
    const idsToReplace = new Set(files.map((file) => file.id));
    setUploads((items) => [
      ...items.filter((item) => !idsToReplace.has(item.id)),
      ...accepted,
    ]);
    void processQueue();
  }

  async function open(attachment: LeadAttachment, download = false) {
    closePreview();
    const ticket = request.current;
    setOpeningId(attachment.id);
    setOpenError("");
    try {
      const url = await dispatch(
        leadAttachmentsApi.endpoints.openLeadAttachment.initiate(
          { leadId, id: attachment.id },
          { track: false },
        ),
      ).unwrap();
      if (!visible.current || request.current !== ticket) {
        URL.revokeObjectURL(url);
        return;
      }
      if (
        download ||
        !attachment.previewable ||
        (attachment.contentType === "application/pdf" &&
          !window.matchMedia("(min-width: 768px)").matches)
      ) {
        try {
          const revoke = downloadObjectUrl(url, attachment.fileName);
          downloads.current.add(revoke);
          window.setTimeout(() => downloads.current.delete(revoke), 1200);
        } catch (error) {
          URL.revokeObjectURL(url);
          throw error;
        }
      } else {
        previewUrl.current = url;
        setPreview({ attachment, url });
      }
    } catch (error) {
      if (visible.current && request.current === ticket)
        setOpenError(
          isApiError(error)
            ? error.message
            : "Could not open the file. Try again.",
        );
    } finally {
      if (visible.current && request.current === ticket) setOpeningId(null);
    }
  }

  return {
    ...query,
    uploads,
    preview,
    openingId,
    openError,
    status,
    closePreview,
    open,
    addFiles: (files: File[]) =>
      enqueue(
        files.map((file) => ({ id: ++fileId.current, file, state: "queued" })),
      ),
    retry: (item: Upload) => enqueue([item]),
    removeUpload: (id: number) =>
      setUploads((items) => items.filter((item) => item.id !== id)),
    deleted: (id: string) => {
      dispatch(
        leadAttachmentsApi.util.updateQueryData(
          "listLeadAttachments",
          leadId,
          (data) => {
            if (data.items.some((item) => item.id === id)) {
              data.items = data.items.filter((item) => item.id !== id);
              data.total--;
            }
          },
        ),
      );
    },
  };
}
