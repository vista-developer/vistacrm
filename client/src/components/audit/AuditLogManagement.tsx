"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { ContentSurface } from "@/components/layout/ContentSurface";
import {
  ActiveFilterChips,
  listFilterChips,
  type FilterChip,
} from "@/components/common/ActiveFilterChips";
import {
  DateRangeFilter,
  dateRangeText,
  readDateRange,
} from "@/components/common/DateRangeFilter";
import { FilterPanel, FilterPanelTrigger } from "@/components/common/FilterPanel";
import { ListPagination, PAGE_SIZE_OPTIONS } from "@/components/common/ListPagination";
import { ListToolbar } from "@/components/common/ListToolbar";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { AuditEntryDialog } from "@/components/audit/AuditEntryDialog";
import { AuditLogTable } from "@/components/audit/AuditLogTable";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { addDays } from "@/lib/company-time";
import {
  AUDIT_ENTITY_CHOICES,
  AUDIT_ENTITY_LABEL,
  AUDIT_KIND_CHOICES,
  AUDIT_KIND_LABEL,
  SYSTEM_ACTOR,
  isAuditEntity,
  isAuditKind,
} from "@/lib/audit-log";
import { isApiError } from "@/lib/api-error";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
} from "@/lib/list-params";
import {
  useAuditLogPeopleQuery,
  useListAuditLogQuery,
} from "@/store/api/auditApi";
import type { AuditLogItem } from "@/types";

const DEFAULT_PAGE_SIZE = 50;
const NOUN = { singular: "entry", plural: "entries" };
const CLEAR_FILTERS = {
  dates: null,
  people: null,
  type: null,
  what: null,
  record: null,
};

const isPerson = (v: string): boolean => v === SYSTEM_ACTOR || isUuid(v);

function parseSize(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.some((o) => o === n) ? n : DEFAULT_PAGE_SIZE;
}

/**
 * `/settings/audit-log`: every recorded change across the company, newest first (always the
 * whole company; the server has no scope for it). Dates (default: the last 30 days), people,
 * record type, what happened, one record's trail and the page live in the URL. It is never
 * exported. A row opens its old and new values.
 */
export function AuditLogManagement() {
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const entry = useExitableDialog<AuditLogItem>();
  const today = useCompanyToday();
  const lastYearFrom = addDays(today, -365);
  const rangeText = (from: string, to: string) =>
    from === lastYearFrom && to === today ? "Last 12 months" : dateRangeText(from, to);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const read = (params: URLSearchParams) => ({
    dates: readDateRange(params.get("dates")),
    people: parseListParam(params.get("people"), isPerson),
    types: parseListParam(params.get("type"), isAuditEntity),
    kinds: parseListParam(params.get("what"), isAuditKind),
    record: ((id) => (id && isUuid(id) ? id : null))(params.get("record")),
  });
  const filters = read(searchParams);
  const values = read(latestParams);
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));

  const peopleQuery = useAuditLogPeopleQuery();
  const { data, currentData, isLoading, isError, error, isFetching, refetch } =
    useListAuditLogQuery(
      {
      page,
      limit: pageSize,
      from: filters.dates.from || undefined,
      to: filters.dates.to || undefined,
      actorIds: joinListParam(filters.people),
      entities: joinListParam(filters.types),
      kinds: joinListParam(filters.kinds),
      entityId: filters.record ?? undefined,
      },
      { refetchOnMountOrArgChange: true },
    );

  const personOptions = [
    { value: SYSTEM_ACTOR, label: "System" },
    ...(peopleQuery.data ?? []).map((p) => ({
      value: p.id,
      label: p.active ? p.name : `${p.name} (inactive)`,
    })),
  ];
  const personName = (id: string) =>
    personOptions.find((o) => o.value === id)?.label ?? "Someone";

  const fields = {
    people: listFieldHandlers(setParams, "people", { accept: isPerson }),
    type: listFieldHandlers(setParams, "type", { accept: isAuditEntity }),
    what: listFieldHandlers(setParams, "what", { accept: isAuditKind }),
  };

  const hasDates = Boolean(values.dates.from || values.dates.to);
  const count =
    (hasDates ? 1 : 0) +
    (values.people.length > 0 ? 1 : 0) +
    (values.types.length > 0 ? 1 : 0) +
    (values.kinds.length > 0 ? 1 : 0) +
    (values.record ? 1 : 0);
  const clearFilters = () => setParams({ ...CLEAR_FILTERS, page: null });

  const chips: FilterChip[] = [
    ...(hasDates
      ? [
          {
            key: "dates",
            label: rangeText(values.dates.from, values.dates.to),
            onRemove: () => setParams({ dates: null, page: null }),
          },
        ]
      : []),
    ...listFilterChips({
      key: "people",
      label: "Person",
      values: values.people,
      nameOf: personName,
      ...fields.people,
    }),
    ...listFilterChips({
      key: "type",
      label: "Record type",
      values: values.types,
      nameOf: (v) => (isAuditEntity(v) ? AUDIT_ENTITY_LABEL[v] : v),
      ...fields.type,
    }),
    ...listFilterChips({
      key: "what",
      label: "What happened",
      values: values.kinds,
      nameOf: (v) => (isAuditKind(v) ? AUDIT_KIND_LABEL[v] : v),
      ...fields.what,
    }),
    ...(values.record
      ? [
          {
            key: "record",
            label: "One record",
            onRemove: () => setParams({ record: null, page: null }),
          },
        ]
      : []),
  ];

  // A bad date range is the one 400 the reader can fix, so it shows under the date filter.
  const apiError = isError && isApiError(error) ? error : null;
  const dateFieldErrors = apiError?.status === 400
    ? [...(apiError.fieldErrors?.from ?? []), ...(apiError.fieldErrors?.to ?? [])]
    : [];
  const dateError = dateFieldErrors.length > 0 ? dateFieldErrors.join(" ") : null;
  const pageError = apiError?.status === 400 && !dateError ? apiError.message : null;

  function showRecord(item: AuditLogItem) {
    entry.hide();
    setParams({
      dates: `${lastYearFrom}..${today}`,
      record: item.entityId,
      type: item.entity,
      people: null,
      what: null,
      page: null,
    });
  }

  const toolbar = (
    <>
      <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
        <div className="px-4 py-2.5 lg:px-6">
          <ListToolbar
            refreshLabel="Refresh the audit log"
            onRefresh={() => void refetch()}
            isRefreshing={isFetching}
          >
            <FilterPanelTrigger activeCount={count} />
          </ListToolbar>
        </div>
        <FilterPanel
          activeCount={count}
          total={data?.total}
          isUpdating={isFetching}
          noun={NOUN}
          onClearAll={clearFilters}
        >
          <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
            <DateRangeFilter
              title="Dates"
              verb="Dates"
              param="dates"
              from={values.dates.from}
              to={values.dates.to}
              setParams={setParams}
            />
            {dateError ? (
              <p role="alert" className="text-sm text-destructive">
                {dateError}
              </p>
            ) : hasDates ? null : (
              <p className="text-xs text-muted-foreground">
                Without dates, the last 30 days are shown.
              </p>
            )}
          </div>
          <MultiFilterSelect
            label="Person"
            allLabel="Anyone"
            options={personOptions}
            selected={values.people}
            nameOf={personName}
            onToggle={fields.people.onToggle}
            onClear={fields.people.onClear}
          />
          <MultiFilterSelect
            label="Record type"
            allLabel="All types"
            options={AUDIT_ENTITY_CHOICES}
            selected={values.types}
            nameOf={(v) => (isAuditEntity(v) ? AUDIT_ENTITY_LABEL[v] : v)}
            onToggle={fields.type.onToggle}
            onClear={fields.type.onClear}
          />
          <MultiFilterSelect
            label="What happened"
            allLabel="Anything"
            options={AUDIT_KIND_CHOICES}
            selected={values.kinds}
            nameOf={(v) => (isAuditKind(v) ? AUDIT_KIND_LABEL[v] : v)}
            onToggle={fields.what.onToggle}
            onClear={fields.what.onClear}
          />
        </FilterPanel>
      </Collapsible>
      {filtersOpen ? null : (
        <ActiveFilterChips
          chips={chips}
          onClearAll={clearFilters}
          className="border-t border-border/60 px-4 py-2 lg:px-6"
        />
      )}
    </>
  );

  const footer =
    !isLoading && data ? (
      <ListPagination
        page={data.page}
        limit={data.limit}
        total={data.total}
        isFetching={isFetching}
        onLimitChange={(next) =>
          setParams({ size: next === DEFAULT_PAGE_SIZE ? null : String(next), page: null })
        }
        onPageChange={(next) => setParams({ page: next > 1 ? String(next) : null })}
      />
    ) : null;

  const pastEnd = Boolean(
    currentData && currentData.items.length === 0 && currentData.total > 0,
  );
  const lastPage = currentData
    ? Math.max(1, Math.ceil(currentData.total / currentData.limit))
    : 1;
  const { hide: hideEntry } = entry;
  useEffect(() => {
    if (pastEnd && !isFetching) {
      setParams({ page: lastPage > 1 ? String(lastPage) : null });
    }
  }, [pastEnd, isFetching, lastPage, setParams]);
  useEffect(() => () => hideEntry(), [hideEntry]);
  let content;
  if (isLoading || (pastEnd && !isError)) {
    content = (
      <div
        aria-busy="true"
        aria-label="Loading the audit log"
        className="flex flex-col gap-2 p-4 lg:p-6"
      >
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  } else if (isError && !data) {
    content = (
      <div className="flex flex-col gap-3 p-4 lg:p-6">
        <Alert variant="destructive">
          <AlertTitle>The audit log could not be loaded</AlertTitle>
          <AlertDescription>
            {pageError ?? "The audit log could not be loaded. Try again."}
          </AlertDescription>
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
    );
  } else if (data && data.items.length === 0) {
    content = (
      <div className="flex flex-col items-start gap-3 p-4 py-8 lg:p-6">
        <p className="text-sm text-muted-foreground">
          Nothing was recorded for these filters.
        </p>
        {count > 0 ? (
          <Button variant="secondary" className="max-md:h-11" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : null}
      </div>
    );
  } else if (data) {
    content = <AuditLogTable items={data.items} onOpen={(item) => entry.show(item)} />;
  } else {
    content = null;
  }

  return (
    <ContentSurface className="overflow-hidden p-0 sm:p-0">
      <div className="border-b border-border/60">{toolbar}</div>
      {content}
      {footer ? <div className="border-t border-border/60 px-4 py-2 lg:px-6">{footer}</div> : null}
      <AuditEntryDialog
        item={entry.value}
        people={data?.people ?? {}}
        open={entry.open}
        onOpenChange={(next) => (next ? undefined : entry.hide())}
        onExited={entry.clear}
        onShowRecord={showRecord}
      />
    </ContentSurface>
  );
}
