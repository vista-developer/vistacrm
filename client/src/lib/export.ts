import type { ComponentType } from "react";
import type { ThunkAction, UnknownAction } from "@reduxjs/toolkit";
import type { SetParams } from "@/lib/list-params";
import type { RootState } from "@/store";
import type {
  ExportColumnInfo,
  ExportCount,
  ExportCountParams,
  ExportFormat,
  ExportListParams,
  ExportParams,
  ExportedFile,
  PermissionModule,
} from "@/types";

/** The part of an RTK Query count endpoint the dialog uses. */
export type ExportCountEndpoint<A> = {
  useQuery: (
    arg: A,
    options?: { skip?: boolean },
  ) => {
    data?: ExportCount;
    isFetching: boolean;
    isLoading: boolean;
    isError: boolean;
    refetch: () => unknown;
  };
};

/** The part of an RTK Query download mutation `useExportDownload` uses. */
export type ExportDownloadEndpoint<A> = {
  initiate: (
    arg: A,
    options?: { track?: boolean },
  ) => ThunkAction<
    { unwrap: () => Promise<ExportedFile> },
    RootState,
    unknown,
    UnknownAction
  >;
};

/**
 * What the export dialog needs to know about one list (feature 27, B2.8). `P` is the list's own
 * query params type, `F` the filter values the list reads from its URL.
 */
export type ExportListConfig<P, F> = {
  /** "Export leads". */
  title: string;
  /** The file name stem the server uses, "leads". */
  stem: string;
  module: PermissionModule;
  /** The list's own filter reader. The dialog reads the page's URL, and its own copy of it. */
  readFilters: (params: URLSearchParams) => F;
  /** The list's own filter-to-API mapping, with the search text and the page's raw `sort`. */
  toApiParams: (
    filters: F,
    search: string,
    sort: string,
  ) => ExportListParams<P>;
  /** The same filter fields the list's filter panel shows, against the dialog's copy of the URL. */
  FilterFields: ComponentType<{ values: F; setParams: SetParams }>;
  countEndpoint: ExportCountEndpoint<ExportCountParams<P>>;
  downloadEndpoint: ExportDownloadEndpoint<ExportParams<P>>;
  /** Leads, Companies, Contacts and Deals: ticked rows can be exported alone. */
  selectable: boolean;
  /** Placeholder of the dialog's search box; leave out when the list has no search. */
  searchPlaceholder?: string;
  /** The longest search text, as on the list. Set with `searchPlaceholder`. */
  maxSearch?: number;
  /** Report tables: the period and people are fixed, shown through `summary`, not edited. */
  fixed?: boolean;
};

/** Applies a `setParams` patch to a copy of the query (the dialog's own, never the page's). */
export function applyParamsPatch(
  prev: URLSearchParams,
  patch: Parameters<SetParams>[0],
): URLSearchParams {
  const next = new URLSearchParams(prev);
  const changes =
    typeof patch === "function" ? patch(new URLSearchParams(next)) : patch;
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === "") next.delete(key);
    else next.set(key, value);
  }
  next.delete("page");
  return next;
}

/** The file name the server makes, so a saved file is named the same when no header is readable. */
export function exportFileName(
  stem: string,
  selected: boolean,
  today: string,
  format: ExportFormat,
): string {
  return `${stem}${selected ? "-selected" : ""}-${today}.${format}`;
}

/**
 * The columns that go in the file, in registry order: the ticked ones, plus the currency column
 * of every ticked money column. `chosen` is null while the person has not touched the list, which
 * means the defaults.
 */
export function effectiveColumns(
  columns: readonly ExportColumnInfo[],
  chosen: ReadonlySet<string> | null,
): Set<string> {
  const base = chosen ?? new Set(columns.filter((c) => c.defaultOn).map((c) => c.key));
  const out = new Set<string>();
  for (const column of columns) {
    if (base.has(column.key)) {
      out.add(column.key);
      if (column.type === "money" && column.currencyKey) out.add(column.currencyKey);
    }
  }
  return out;
}

/** The currency columns that must stay ticked because a money column that is ticked needs them. */
export function lockedColumns(
  columns: readonly ExportColumnInfo[],
  chosen: ReadonlySet<string> | null,
): Set<string> {
  const base = chosen ?? new Set(columns.filter((c) => c.defaultOn).map((c) => c.key));
  const locked = new Set<string>();
  for (const column of columns) {
    if (base.has(column.key) && column.type === "money" && column.currencyKey) {
      locked.add(column.currencyKey);
    }
  }
  return locked;
}

const COUNT_FORMAT = new Intl.NumberFormat("en-US");
export const formatCount = (n: number): string => COUNT_FORMAT.format(n);
