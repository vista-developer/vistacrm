"use client";

import { useCallback } from "react";
import { useExportDownload } from "@/hooks/useExportDownload";
import { templateFallbackName } from "@/lib/imports";
import { importsApi } from "@/store/api/importsApi";
import type { ImportTarget, ImportTemplateRequest } from "@/types";

/** Downloads the empty file with the import's column headings (Excel or CSV). */
export function useImportTemplate(entity: ImportTarget) {
  const download = useExportDownload();
  const { run } = download;
  const get = useCallback(
    (format: ImportTemplateRequest["format"]) =>
      run<ImportTemplateRequest>(
        importsApi.endpoints.downloadImportTemplate,
        { entity, format },
        templateFallbackName(entity, format),
      ),
    [run, entity],
  );
  return { get, downloading: download.downloading, error: download.error, clearError: download.clearError };
}
