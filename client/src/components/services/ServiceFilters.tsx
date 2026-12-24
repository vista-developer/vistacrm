"use client";

import { useState } from "react";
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
import { FilterPanel } from "@/components/common/FilterPanel";
import {
  SEARCH_THRESHOLD,
  type SelectOption,
} from "@/components/common/FilterSelect";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { OwnerFilterSelect } from "@/components/common/OwnerFilterSelect";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  FILTER_OPTIONS_LIMIT,
  type useSelectedFilterNames,
} from "@/hooks/useSelectedFilterNames";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
  type SetParams,
} from "@/lib/list-params";
import { SERVICE_OUTCOMES } from "@/lib/constants";
import {
  SERVICE_CYCLE_STATUSES,
  SERVICE_CYCLE_STATUS_LABEL,
  SERVICE_DUE_FILTERS,
  SERVICE_DUE_FILTER_LABEL,
  SERVICE_OUTCOME_LABEL,
} from "@/lib/service-work";
import { useListAccountOptionsQuery } from "@/store/api/accountsApi";
import { useListServicesQuery } from "@/store/api/catalogApi";
import type {
  ServiceCycleStatus,
  ServiceDueFilter,
  ServiceOutcome,
} from "@/types";

const NOUN = { singular: "item", plural: "items" };

export type ServiceFilterNames = ReturnType<typeof useSelectedFilterNames>;

export type ServiceFilterValues = {
  /** List view only; the board has a column per status. */
  statuses: ServiceCycleStatus[];
  due: ServiceDueFilter[];
  /** Who does it: person ids. */
  owners: string[];
  /** Catalog service ids. */
  services: string[];
  /** Client (company) ids. */
  clients: string[];
  /** Due between, "YYYY-MM-DD" or "" when that end is open (any status). */
  dueFrom: string;
  dueTo: string;
  /** What became of the work due in a period (Plan 26 B). */
  outcomes: ServiceOutcome[];
};

const statusOf = (value: string): value is ServiceCycleStatus =>
  SERVICE_CYCLE_STATUSES.some((s) => s === value);
const dueOf = (value: string): value is ServiceDueFilter =>
  SERVICE_DUE_FILTERS.some((s) => s === value);

const STATUS_OPTIONS: SelectOption[] = SERVICE_CYCLE_STATUSES.map((value) => ({
  value,
  label: SERVICE_CYCLE_STATUS_LABEL[value],
}));
const outcomeOf = (value: string): value is ServiceOutcome =>
  SERVICE_OUTCOMES.some((o) => o === value);
const OUTCOME_OPTIONS: SelectOption[] = SERVICE_OUTCOMES.map((value) => ({
  value,
  label: SERVICE_OUTCOME_LABEL[value],
}));
const outcomeName = (v: string) => SERVICE_OUTCOME_LABEL[v as ServiceOutcome] ?? v;

const DUE_OPTIONS: SelectOption[] = SERVICE_DUE_FILTERS.map((value) => ({
  value,
  label: SERVICE_DUE_FILTER_LABEL[value],
}));

const statusName = (v: string) =>
  SERVICE_CYCLE_STATUS_LABEL[v as ServiceCycleStatus] ?? v;
const dueName = (v: string) => SERVICE_DUE_FILTER_LABEL[v as ServiceDueFilter] ?? v;

export const CLEAR_SERVICE_FILTERS = {
  status: null,
  due: null,
  who: null,
  service: null,
  client: null,
  "due-between": null,
  outcome: null,
};

/** Reads the filters from a URL query. Invalid and duplicate values are dropped. */
export function readServiceFilters(
  params: URLSearchParams,
  access: { owners: boolean; services: boolean; clients: boolean },
): ServiceFilterValues {
  const dueBetween = readDateRange(params.get("due-between"));
  return {
    dueFrom: dueBetween.from,
    dueTo: dueBetween.to,
    outcomes: parseListParam(params.get("outcome"), outcomeOf) as ServiceOutcome[],
    statuses: parseListParam(params.get("status"), statusOf) as ServiceCycleStatus[],
    due: parseListParam(params.get("due"), dueOf) as ServiceDueFilter[],
    owners: access.owners ? parseListParam(params.get("who"), isUuid) : [],
    services: access.services ? parseListParam(params.get("service"), isUuid) : [],
    clients: access.clients ? parseListParam(params.get("client"), isUuid) : [],
  };
}

/** Number of fields in use (not values). The board ignores Status. */
export function countServiceFilters(
  values: ServiceFilterValues,
  board: boolean,
): number {
  return [
    board ? [] : values.statuses,
    values.due,
    values.owners,
    values.services,
    values.clients,
    values.outcomes,
  ].filter((list) => list.length > 0).length + (values.dueFrom || values.dueTo ? 1 : 0);
}

/** API values shared by the list, the board and the summary. */
export function serviceFilterApiParams(values: ServiceFilterValues) {
  return {
    due: joinListParam(values.due),
    assigneeIds: joinListParam(values.owners),
    serviceIds: joinListParam(values.services),
    accountIds: joinListParam(values.clients),
    dueFrom: values.dueFrom || undefined,
    dueTo: values.dueTo || undefined,
    outcomes: joinListParam(values.outcomes),
  };
}

function useFieldHandlers(setParams: SetParams, names: ServiceFilterNames) {
  return {
    status: listFieldHandlers(setParams, "status", { accept: statusOf }),
    due: listFieldHandlers(setParams, "due", { accept: dueOf }),
    who: listFieldHandlers(setParams, "who", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
    service: listFieldHandlers(setParams, "service", { accept: isUuid }),
    outcome: listFieldHandlers(setParams, "outcome", { accept: outcomeOf }),
    client: listFieldHandlers(setParams, "client", {
      accept: isUuid,
      onPick: (id, label) => names.pick("company", id, label),
    }),
  };
}

/** Names of chosen services, from the catalog list. */
function useServiceNames(enabled: boolean) {
  const { data } = useListServicesQuery(undefined, { skip: !enabled });
  return {
    items: data?.items ?? [],
    nameOf: (id: string) =>
      data?.items.find((s) => s.id === id)?.name ?? "Selected service",
  };
}

export function ServiceFilterChips({
  values,
  names,
  board,
  canFilterServices,
  setParams,
  onClearAll,
  className,
}: {
  values: ServiceFilterValues;
  names: ServiceFilterNames;
  board: boolean;
  canFilterServices: boolean;
  setParams: SetParams;
  onClearAll: () => void;
  className?: string;
}) {
  const fields = useFieldHandlers(setParams, names);
  const services = useServiceNames(canFilterServices && values.services.length > 0);
  const chips: FilterChip[] = [
    ...(board
      ? []
      : listFilterChips({
          key: "status",
          label: "Status",
          values: values.statuses,
          nameOf: statusName,
          ...fields.status,
        })),
    ...listFilterChips({
      key: "due",
      label: "Due",
      values: values.due,
      nameOf: dueName,
      ...fields.due,
    }),
    ...(values.dueFrom || values.dueTo
      ? [
          {
            key: "due-between",
            label: `Due ${dateRangeText(values.dueFrom, values.dueTo)}`,
            onRemove: () => setParams({ "due-between": null }),
          },
        ]
      : []),
    ...listFilterChips({
      key: "outcome",
      label: "Outcome",
      values: values.outcomes,
      nameOf: outcomeName,
      ...fields.outcome,
    }),
    ...listFilterChips({
      key: "who",
      label: "Who does it",
      values: values.owners,
      nameOf: names.ownerName,
      ...fields.who,
    }),
    ...listFilterChips({
      key: "service",
      label: "Service",
      values: values.services,
      nameOf: services.nameOf,
      ...fields.service,
    }),
    ...listFilterChips({
      key: "client",
      label: "Client",
      values: values.clients,
      nameOf: names.companyName,
      ...fields.client,
    }),
  ];
  return (
    <ActiveFilterChips chips={chips} onClearAll={onClearAll} className={className} />
  );
}

function ClientSection({
  selected,
  names,
  handlers,
}: {
  selected: string[];
  names: ServiceFilterNames;
  handlers: ReturnType<typeof listFieldHandlers>;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const base = useListAccountOptionsQuery({ limit: FILTER_OPTIONS_LIMIT });
  const found = useListAccountOptionsQuery(
    { search: debounced, limit: FILTER_OPTIONS_LIMIT },
    { skip: !debounced },
  );
  const items = (debounced ? found.data : base.data)?.items ?? [];
  return (
    <MultiFilterSelect
      label="Client"
      allLabel="All clients"
      options={items.map((a) => ({ value: a.id, label: a.name }))}
      selected={selected}
      nameOf={names.companyName}
      onToggle={handlers.onToggle}
      onClear={handlers.onClear}
      search={{
        value: search,
        onChange: setSearch,
        show: (base.data?.total ?? 0) > SEARCH_THRESHOLD,
        serverSide: true,
        isFetching: found.isFetching,
        placeholder: "Search clients",
      }}
    />
  );
}

/** The filter fields without the panel around them: the list's panel and the export dialog both draw these. */
export function ServiceFilterFields({
  values,
  names,
  board,
  showOwnerFilter,
  canFilterServices,
  canFilterClients,
  myId,
  setParams,
}: {
  values: ServiceFilterValues;
  names: ServiceFilterNames;
  board: boolean;
  showOwnerFilter: boolean;
  canFilterServices: boolean;
  canFilterClients: boolean;
  myId: string | undefined;
  setParams: SetParams;
}) {
  const fields = useFieldHandlers(setParams, names);
  const services = useServiceNames(canFilterServices);
  return (
    <>
      {showOwnerFilter ? (
        <OwnerFilterSelect
          module="CLIENT_SERVICES"
          label="Who does it"
          selected={values.owners}
          myId={myId}
          nameOf={names.ownerName}
          onToggle={fields.who.onToggle}
          onClear={fields.who.onClear}
        />
      ) : null}
      {canFilterServices ? (
        <MultiFilterSelect
          label="Service"
          allLabel="All services"
          options={services.items
            .filter((s) => !s.archivedAt)
            .map((s) => ({ value: s.id, label: s.name }))}
          selected={values.services}
          nameOf={services.nameOf}
          onToggle={fields.service.onToggle}
          onClear={fields.service.onClear}
        />
      ) : null}
      {canFilterClients ? (
        <ClientSection
          selected={values.clients}
          names={names}
          handlers={fields.client}
        />
      ) : null}
      <MultiFilterSelect
        label="Due"
        allLabel="Any time"
        options={DUE_OPTIONS}
        selected={values.due}
        nameOf={dueName}
        onToggle={fields.due.onToggle}
        onClear={fields.due.onClear}
      />
      <DateRangeFilter
        title="Due between"
        verb="Due"
        param="due-between"
        from={values.dueFrom}
        to={values.dueTo}
        setParams={setParams}
      />
      <MultiFilterSelect
        label="Outcome"
        allLabel="Any outcome"
        options={OUTCOME_OPTIONS}
        selected={values.outcomes}
        nameOf={outcomeName}
        onToggle={fields.outcome.onToggle}
        onClear={fields.outcome.onClear}
      />
      {board ? null : (
        <MultiFilterSelect
          label="Status"
          allLabel="All except skipped"
          options={STATUS_OPTIONS}
          selected={values.statuses}
          nameOf={statusName}
          onToggle={fields.status.onToggle}
          onClear={fields.status.onClear}
        />
      )}
    </>
  );
}

export function ServiceFilterPanel({
  values,
  names,
  board,
  showOwnerFilter,
  canFilterServices,
  canFilterClients,
  myId,
  total,
  isUpdating,
  setParams,
  onClearAll,
}: {
  values: ServiceFilterValues;
  names: ServiceFilterNames;
  board: boolean;
  showOwnerFilter: boolean;
  canFilterServices: boolean;
  canFilterClients: boolean;
  myId: string | undefined;
  total: number | undefined;
  isUpdating: boolean;
  setParams: SetParams;
  onClearAll: () => void;
}) {
  return (
    <FilterPanel
      activeCount={countServiceFilters(values, board)}
      total={total}
      isUpdating={isUpdating}
      noun={NOUN}
      onClearAll={onClearAll}
    >
      <ServiceFilterFields
        values={values}
        names={names}
        board={board}
        showOwnerFilter={showOwnerFilter}
        canFilterServices={canFilterServices}
        canFilterClients={canFilterClients}
        myId={myId}
        setParams={setParams}
      />
    </FilterPanel>
  );
}
import type { ServiceSortValue } from "@/components/services/ServiceCycleTable";
import type { ListServiceCyclesParams, ServiceCycleSort as ServiceSortKey } from "@/types";

export const SERVICE_SORT_KEYS: ServiceSortKey[] = [
  "dueDate",
  "periodStart",
  "client",
  "service",
  "updatedAt",
];
export const SERVICE_DEFAULT_SORT: ServiceSortValue = "dueDate";
/** The longest search text the list and its export take. */
export const SERVICE_MAX_SEARCH = 200;

/** The sort in the URL ("dueDate" or "-dueDate"), or the default when it is missing or unknown. */
export function parseServiceSort(value: string | null): ServiceSortValue {
  if (!value) return SERVICE_DEFAULT_SORT;
  const key = value.startsWith("-") ? value.slice(1) : value;
  return SERVICE_SORT_KEYS.some((s) => s === key)
    ? (value as ServiceSortValue)
    : SERVICE_DEFAULT_SORT;
}

/** The server takes the field and the direction apart. */
export function splitServiceSort(sort: ServiceSortValue): {
  sort: ServiceSortKey;
  order: "asc" | "desc";
} {
  return sort.startsWith("-")
    ? { sort: sort.slice(1) as ServiceSortKey, order: "desc" }
    : { sort: sort as ServiceSortKey, order: "asc" };
}

/** Search and filters shared by the list, the board and the summary. */
export function serviceSharedApiParams(filters: ServiceFilterValues, search: string) {
  return { search: search || undefined, ...serviceFilterApiParams(filters) };
}

/** The one place the list's query is made from its filters: the page and the export both call it. */
export function serviceListApiParams(
  filters: ServiceFilterValues,
  search: string,
  sort: string | null,
): Omit<ListServiceCyclesParams, "page" | "limit"> {
  return {
    ...serviceSharedApiParams(filters, search),
    statuses: filters.statuses.length > 0 ? filters.statuses.join(",") : undefined,
    ...splitServiceSort(parseServiceSort(sort)),
  };
}
