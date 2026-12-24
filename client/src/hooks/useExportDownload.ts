"use client";

import { useCallback, useRef, useState } from "react";
import { isApiError } from "@/lib/api-error";
import { downloadObjectUrl } from "@/lib/download";
import type { ExportDownloadEndpoint } from "@/lib/export";
import { useAppDispatch } from "@/store";

/**
 * Downloads an export file (feature 27, B2.8). One download at a time. `run` resolves true when the
 * browser was handed the file (the dialog then closes, with no toast) and false on a failure,
 * whose plain message stays in `error` for the dialog to show. The file is saved under the name
 * the server chose, or `fallbackName` when the header cannot be read.
 */
export function useExportDownload() {
  const dispatch = useAppDispatch();
  const running = useRef(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async <A>(
      endpoint: ExportDownloadEndpoint<A>,
      params: A,
      fallbackName: string,
    ): Promise<boolean> => {
      if (running.current) return false;
      running.current = true;
      setDownloading(true);
      setError(null);
      try {
        const file = await dispatch(
          endpoint.initiate(params, { track: false }),
        ).unwrap();
        downloadObjectUrl(file.url, file.fileName ?? fallbackName);
        return true;
      } catch (failure) {
        setError(
          isApiError(failure)
            ? failure.message
            : "The file could not be made. Try again.",
        );
        return false;
      } finally {
        running.current = false;
        setDownloading(false);
      }
    },
    [dispatch],
  );

  const clearError = useCallback(() => setError(null), []);

  return { downloading, error, run, clearError };
}
