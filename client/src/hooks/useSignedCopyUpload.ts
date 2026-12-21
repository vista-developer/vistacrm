"use client";

import { useCallback, useState } from "react";
import { isApiError } from "@/lib/api-error";
import { FILE_SIZE_MESSAGE, SIGNED_COPY_TYPE_MESSAGE } from "@/lib/attachments";
import { registerUploadProgress } from "@/lib/upload-fetch";
import { useAppDispatch } from "@/store";
import { quotationsApi } from "@/store/api/quotationsApi";

function message(error: unknown): string {
  if (!isApiError(error)) return "The file was not saved. Try again.";
  if (error.status === 413) return FILE_SIZE_MESSAGE;
  if (error.status === 400)
    return error.fieldErrors?.file?.[0] ?? SIGNED_COPY_TYPE_MESSAGE;
  if (error.status === 0) return "Connection lost. Try again.";
  return error.message;
}

/**
 * Uploads the signed paper copy of one quotation with progress. `upload` resolves to null when it
 * worked, or to the message to show. The file is never kept in the store.
 */
export function useSignedCopyUpload() {
  const dispatch = useAppDispatch();
  const [percent, setPercent] = useState(0);
  const [sending, setSending] = useState(false);

  const upload = useCallback(
    async (id: string, dealId: string, file: File): Promise<string | null> => {
      setSending(true);
      setPercent(0);
      const progress = registerUploadProgress((loaded, total) =>
        setPercent(total > 0 ? Math.min(100, Math.floor((loaded / total) * 100)) : 0),
      );
      try {
        await dispatch(
          quotationsApi.endpoints.uploadSignedCopy.initiate(
            { id, dealId, file, progressKey: progress.key },
            { track: false },
          ),
        ).unwrap();
        return null;
      } catch (error) {
        return message(error);
      } finally {
        progress.release();
        setSending(false);
      }
    },
    [dispatch],
  );

  return { upload, sending, percent };
}
