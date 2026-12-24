"use client";

import { useMemo, useState, type ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Download04Icon, Loading03Icon } from "@hugeicons/core-free-icons";
import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import { ExportColumnChecklist } from "@/components/common/ExportColumnChecklist";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useExportDownload } from "@/hooks/useExportDownload";
import { EXPORT_COUNT_DEBOUNCE_MS, EXPORT_MAX_IDS } from "@/lib/constants";
import {
  applyParamsPatch,
  effectiveColumns,
  exportFileName,
  formatCount,
  type ExportListConfig,
} from "@/lib/export";
import type { ExportCountParams, ExportFormat, ExportParams } from "@/types";

const FORMAT_CHOICES = [
  { value: "xlsx", label: "Excel (.xlsx)" },
  { value: "csv", label: "CSV" },
] as const;

const FORMAT_HINT: Record<ExportFormat, string> = {
  xlsx: "Dates, amounts and lists keep their format.",
  csv: "Plain text for other systems.",
};

type RowsChoice = "all" | "selected";

/**
 * "Export {noun}": choose the file type, the rows (all that match, or only the ticked ones), the
 * filters (the list's, pre-filled and editable here without touching the list behind) and the
 * columns, then download. The count line says how many rows the file will hold, before anything is
 * made. The body is mounted only while the dialog is open, so every opening starts fresh.
 */
export function ExportDialog<P, F>({
  config,
  open,
  onOpenChange,
  pageParams,
  selectedIds = [],
  initialRows = "all",
  summary,
}: {
  config: ExportListConfig<P, F>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The list's current URL query, including its search and sort. */
  pageParams: URLSearchParams;
  /** Ticked rows (Leads, Companies, Contacts, Deals). */
  selectedIds?: string[];
  initialRows?: RowsChoice;
  /** Report tables: the read-only period and people lines. */
  summary?: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 p-0 sm:max-w-2xl md:max-w-[min(72rem,calc(100vw-4rem))] max-md:inset-0 max-md:start-0 max-md:top-0 max-md:h-svh max-md:max-h-none max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none rtl:max-md:translate-x-0">
        <ExportBody
          config={config}
          close={() => onOpenChange(false)}
          pageParams={pageParams}
          selectedIds={selectedIds}
          initialRows={initialRows}
          summary={summary}
        />
      </DialogContent>
    </Dialog>
  );
}

function SectionTitle({ id, children }: { id: string; children: string }) {
  return (
    <h3 id={id} className="text-sm font-medium">
      {children}
    </h3>
  );
}

function ExportBody<P, F>({
  config,
  close,
  pageParams,
  selectedIds,
  initialRows,
  summary,
}: {
  config: ExportListConfig<P, F>;
  close: () => void;
  pageParams: URLSearchParams;
  selectedIds: string[];
  initialRows: RowsChoice;
  summary?: ReactNode;
}) {
  const today = useCompanyToday();
  const download = useExportDownload();
  const ids = useMemo(
    () => selectedIds.slice(0, EXPORT_MAX_IDS),
    [selectedIds],
  );
  const canPickRows = config.selectable && ids.length > 0 && !config.fixed;

  const [format, setFormat] = useState<ExportFormat>("xlsx");
  const [rows, setRows] = useState<RowsChoice>(
    canPickRows ? initialRows : "all",
  );
  const [local, setLocal] = useState(() => new URLSearchParams(pageParams));
  const maxSearch = config.maxSearch ?? 0;
  const pageSearch = (pageParams.get("q") ?? "").slice(0, maxSearch);
  const [search, setSearch] = useState(pageSearch);
  const [chosen, setChosen] = useState<Set<string> | null>(null);

  const selectedMode = canPickRows && rows === "selected";
  const sortRaw = pageParams.get("sort") ?? "";
  const filters = config.readFilters(selectedMode ? pageParams : local);
  const searchText = selectedMode
    ? pageSearch
    : config.searchPlaceholder
      ? search.trim().slice(0, maxSearch)
      : "";
  const listParams = config.toApiParams(filters, searchText, sortRaw);
  const countArgs = {
    ...listParams,
    ids: selectedMode ? ids.join(",") : undefined,
  } as ExportCountParams<P>;

  // The rows are counted again a moment after the last change, not on every key.
  const argsKey = JSON.stringify(countArgs);
  const settledKey = useDebouncedValue(argsKey, EXPORT_COUNT_DEBOUNCE_MS);
  const settledArgs = useMemo(
    () => JSON.parse(settledKey) as ExportCountParams<P>,
    [settledKey],
  );
  const count = config.countEndpoint.useQuery(settledArgs);
  const counting = argsKey !== settledKey || count.isFetching;
  const counted = count.data;
  const columns = counted?.columns;
  const ticked = columns
    ? effectiveColumns(columns, chosen)
    : new Set<string>();

  const overCap = counted ? counted.rows > counted.max : false;
  const countFailed = count.isError && !counting;
  const canDownload =
    !counting &&
    !count.isError &&
    counted !== undefined &&
    counted.rows > 0 &&
    !overCap &&
    ticked.size > 0 &&
    !download.downloading;

  const edited =
    local.toString() !== pageParams.toString() || search !== pageSearch;

  async function onDownload() {
    if (!columns || !counted) return;
    const keys = columns.filter((c) => ticked.has(c.key)).map((c) => c.key);
    const params = {
      ...countArgs,
      format,
      columns: keys.join(","),
    } as ExportParams<P>;
    const ok = await download.run(
      config.downloadEndpoint,
      params,
      exportFileName(config.stem, selectedMode, today, format),
    );
    if (ok) close();
  }

  function countMessage(): string {
    if (!counted) return "";
    if (overCap) {
      return `This list has ${formatCount(counted.rows)} rows. Narrow the filters to ${formatCount(counted.max)} or fewer to export.`;
    }
    if (counted.rows === 0) return "No rows match these filters.";
    const n = formatCount(counted.rows);
    if (selectedMode) {
      return `${n} of ${ids.length} selected ${ids.length === 1 ? "row" : "rows"} will be exported.`;
    }
    return `${n} ${counted.rows === 1 ? "row" : "rows"} will be exported.`;
  }

  const fixed = Boolean(config.fixed);
  const FilterFields = config.FilterFields;

  return (
    <>
      <DialogHeader className="px-6 pt-6 pb-4 pe-14">
        <DialogTitle>{config.title}</DialogTitle>
        <DialogDescription>Choose what goes in the file.</DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-col gap-6 overflow-y-auto px-6 pb-4 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-0 lg:overflow-hidden lg:p-0">
        <div className="flex min-w-0 flex-col gap-6 lg:min-h-0 lg:overflow-y-auto lg:px-6 lg:pb-4">
          <section
            aria-labelledby="export-format"
            className="flex flex-col gap-2"
          >
            <SectionTitle id="export-format">File type</SectionTitle>
            <ChoiceButtons
              label="File type"
              options={FORMAT_CHOICES}
              value={format}
              onChange={(next) => {
                download.clearError();
                setFormat(next);
              }}
              disabled={download.downloading}
              className="[&_button]:max-md:h-11"
            />
            <p className="text-sm text-muted-foreground">
              {FORMAT_HINT[format]}
            </p>
          </section>

          {canPickRows ? (
            <section
              aria-labelledby="export-rows"
              className="flex flex-col gap-2"
            >
              <SectionTitle id="export-rows">Rows</SectionTitle>
              <ChoiceButtons
                label="Rows"
                options={[
                  { value: "all", label: "All matching rows" },
                  { value: "selected", label: `Selected rows (${ids.length})` },
                ]}
                value={rows}
                onChange={(next) => {
                  download.clearError();
                  setRows(next);
                }}
                disabled={download.downloading}
                className="[&_button]:max-md:h-11"
              />
            </section>
          ) : null}

          {fixed ? (
            summary ? (
              <section
                aria-labelledby="export-summary"
                className="flex flex-col gap-2"
              >
                <SectionTitle id="export-summary">This report</SectionTitle>
                <div className="flex flex-col gap-1 text-sm">{summary}</div>
                <p className="text-sm text-muted-foreground">
                  Change them on the report page.
                </p>
              </section>
            ) : null
          ) : (
            <section
              aria-labelledby="export-filters"
              className="flex flex-col gap-3"
            >
              <SectionTitle id="export-filters">Filters</SectionTitle>
              {selectedMode ? (
                <p className="text-sm text-muted-foreground">
                  Only selected rows that still match the list&apos;s filters
                  are exported.
                </p>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {config.searchPlaceholder ? (
                      <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2 xl:col-span-3">
                        <Label
                          htmlFor="export-search"
                          className="text-xs text-muted-foreground"
                        >
                          Search
                        </Label>
                        <Input
                          id="export-search"
                          type="search"
                          maxLength={maxSearch}
                          placeholder={config.searchPlaceholder}
                          value={search}
                          disabled={download.downloading}
                          className="max-md:h-11"
                          onChange={(e) => {
                            download.clearError();
                            setSearch(e.target.value);
                          }}
                        />
                      </div>
                    ) : null}
                    <FilterFields
                      values={filters}
                      setParams={(patch) => {
                        download.clearError();
                        setLocal((prev) => applyParamsPatch(prev, patch));
                      }}
                    />
                  </div>
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="max-md:h-11"
                      disabled={!edited || download.downloading}
                      onClick={() => {
                        download.clearError();
                        setLocal(new URLSearchParams(pageParams));
                        setSearch(pageSearch);
                      }}
                    >
                      Use the list&apos;s filters
                    </Button>
                  </div>
                </>
              )}
            </section>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-6 lg:min-h-0 lg:overflow-y-auto lg:border-s lg:border-border/60 lg:px-6 lg:pb-4">
          <section
            aria-labelledby="export-columns"
            className="flex flex-col gap-3"
          >
            <SectionTitle id="export-columns">Columns</SectionTitle>
            {countFailed && !columns ? (
              <p className="text-sm text-muted-foreground">
                The columns could not be loaded.
              </p>
            ) : (
              <ExportColumnChecklist
                columns={columns}
                chosen={chosen}
                onChange={(next) => {
                  download.clearError();
                  setChosen(next);
                }}
                disabled={download.downloading}
              />
            )}
          </section>
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-border/60 px-6 py-4">
        {download.error ? (
          <Alert variant="destructive">
            <AlertDescription>{download.error}</AlertDescription>
          </Alert>
        ) : null}
        <div role="status" aria-live="polite" className="min-h-5 text-sm">
          {countFailed ? (
            <span className="flex flex-wrap items-center gap-2">
              The rows could not be counted.
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 max-md:min-h-11"
                onClick={() => void count.refetch()}
              >
                Retry
              </Button>
            </span>
          ) : counting && !counted ? (
            <span className="flex items-center gap-2 text-muted-foreground">
              <HugeiconsIcon
                icon={Loading03Icon}
                strokeWidth={2}
                aria-hidden
                className="size-4 motion-safe:animate-spin"
              />
              Counting rows…
            </span>
          ) : counted ? (
            <span
              className={
                counting
                  ? "flex items-center gap-2 text-muted-foreground opacity-60"
                  : overCap
                    ? "text-destructive"
                    : "tabular-nums"
              }
            >
              {counting ? (
                <>
                  <HugeiconsIcon
                    icon={Loading03Icon}
                    strokeWidth={2}
                    aria-hidden
                    className="size-4 motion-safe:animate-spin"
                  />
                  <span className="sr-only">Counting rows…</span>
                </>
              ) : null}
              {countMessage()}
            </span>
          ) : null}
        </div>
        <DialogFooter className="max-md:flex-row max-md:justify-end">
          <Button
            type="button"
            variant="outline"
            className="max-md:h-11"
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="max-md:h-11"
            disabled={!canDownload}
            onClick={() => void onDownload()}
          >
            {download.downloading ? (
              <>
                <HugeiconsIcon
                  icon={Loading03Icon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                  className="motion-safe:animate-spin"
                />
                Preparing file…
              </>
            ) : (
              <>
                <HugeiconsIcon
                  icon={Download04Icon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                />
                Download
              </>
            )}
          </Button>
        </DialogFooter>
      </div>
    </>
  );
}
