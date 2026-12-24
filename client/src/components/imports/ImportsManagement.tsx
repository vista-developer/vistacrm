"use client";

import { useEffect } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ListPagination } from "@/components/common/ListPagination";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { ImportJobSheet } from "@/components/imports/ImportJobSheet";
import { ImportJobTable } from "@/components/imports/ImportJobTable";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import {
  IMPORT_ENTITY_CHOICES,
  IMPORT_STATUS_CHOICES,
} from "@/lib/imports";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
} from "@/lib/list-params";
import { useListImportsQuery } from "@/store/api/importsApi";
import type { ImportEntity, ImportStatus } from "@/types";

const PAGE_SIZE = 25;

const isEntity = (v: string): v is ImportEntity =>
  IMPORT_ENTITY_CHOICES.some((c) => c.value === v);
const isStatus = (v: string): v is ImportStatus =>
  IMPORT_STATUS_CHOICES.some((c) => c.value === v);

const labelOf = (choices: { value: string; label: string }[]) => (v: string) =>
  choices.find((c) => c.value === v)?.label ?? v;

/**
 * `/settings/imports`: your imports, and other people's when you have the Imports view right.
 * What and Status filters and the page live in the URL. A row opens the import in a sheet; a
 * `?job=` link (from the "The import goes on" notice) opens one at once.
 */
export function ImportsManagement() {
  const { searchParams, latestParams, setParams, clear } = useUrlQuery();
  const sheet = useExitableDialog<string>();

  const what = parseListParam(searchParams.get("what"), isEntity);
  const status = parseListParam(searchParams.get("status"), isStatus);
  const whatNow = parseListParam(latestParams.get("what"), isEntity);
  const statusNow = parseListParam(latestParams.get("status"), isStatus);
  const page = parsePage(searchParams.get("page"));

  const jobParam = searchParams.get("job");
  const { show } = sheet;
  useEffect(() => {
    if (jobParam && isUuid(jobParam)) {
      show(jobParam);
      setParams({ job: null, page: null });
    }
    // Only the link's own job id matters; `setParams` changes with the URL it just changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobParam, show]);

  const { data, isLoading, isError, isFetching, refetch } = useListImportsQuery({
    page,
    limit: PAGE_SIZE,
    entities: joinListParam(what),
    statuses: joinListParam(status),
  });

  const fields = {
    what: listFieldHandlers(setParams, "what", { accept: isEntity }),
    status: listFieldHandlers(setParams, "status", { accept: isStatus }),
  };
  const filtered = what.length > 0 || status.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-48 max-sm:w-full">
          <MultiFilterSelect
            label="What"
            allLabel="Everything"
            options={IMPORT_ENTITY_CHOICES}
            selected={whatNow}
            nameOf={labelOf(IMPORT_ENTITY_CHOICES)}
            onToggle={fields.what.onToggle}
            onClear={fields.what.onClear}
          />
        </div>
        <div className="w-48 max-sm:w-full">
          <MultiFilterSelect
            label="Status"
            allLabel="Any status"
            options={IMPORT_STATUS_CHOICES}
            selected={statusNow}
            nameOf={labelOf(IMPORT_STATUS_CHOICES)}
            onToggle={fields.status.onToggle}
            onClear={fields.status.onClear}
          />
        </div>
      </div>

      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading imports"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : isError && !data ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>Imports could not be loaded</AlertTitle>
            <AlertDescription>Something went wrong. Try again.</AlertDescription>
          </Alert>
          <div>
            <Button
              variant="secondary"
              className="max-md:h-11"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          </div>
        </div>
      ) : data && data.items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
          <p className="text-sm text-muted-foreground">
            {filtered ? "No imports match these filters." : "No imports yet."}
          </p>
          {filtered ? (
            <Button variant="secondary" className="max-md:h-11" onClick={clear}>
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : data ? (
        <>
          <ImportJobTable jobs={data.items} onOpen={(job) => sheet.show(job.id)} />
          <ListPagination
            page={data.page}
            limit={data.limit}
            total={data.total}
            isFetching={isFetching}
            onPageChange={(next) =>
              setParams({ page: next > 1 ? String(next) : null })
            }
          />
        </>
      ) : null}

      <ImportJobSheet
        jobId={sheet.value}
        open={sheet.open}
        onOpenChange={(next) => (next ? undefined : sheet.hide())}
        onExited={sheet.clear}
      />
    </div>
  );
}
