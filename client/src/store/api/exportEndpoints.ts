import { exportFileResponseHandler } from "@/lib/file-response";
import type { ExportCountParams, ExportParams } from "@/types";

/**
 * The request shapes every export endpoint shares (feature 27, Part B). Each list's slice builds
 * its own two endpoints from these, so the URL, the query string and the file handling are
 * written once. The count is a normal `{ success, data }` answer; the file is not.
 */
export const exportCountQuery =
  <P>(url: string) =>
  (params: ExportCountParams<P>) => ({ url, params });

export const exportFileQuery =
  <P>(url: string) =>
  (params: ExportParams<P>) => ({
    url,
    method: "GET" as const,
    params,
    responseHandler: exportFileResponseHandler,
    cache: "no-store" as const,
  });
