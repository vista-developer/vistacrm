"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { MoneyValue } from "@/components/common/MoneyValue";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { OwnerFilterSelect } from "@/components/common/OwnerFilterSelect";
import {
  TABLE_EDGE_END as EDGE_END,
  TABLE_EDGE_START as EDGE_START,
  TABLE_HEAD as HEAD,
} from "@/components/common/SortHead";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { shortDay } from "@/lib/engagements";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
} from "@/lib/list-params";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useGetMeQuery } from "@/store/api/authApi";
import {
  useGetTaxInvoicesSummaryQuery,
  useListTaxInvoicesQuery,
} from "@/store/api/billingApi";
import { useListCurrencyOptionsQuery } from "@/store/api/settingsApi";
import type { PermissionScope, TaxInvoiceListRow } from "@/types";

const DEFAULT_PAGE_SIZE = 25;
const NOUN = { singular: "tax invoice", plural: "tax invoices" };
const CLEAR_FILTERS = { issued: null, currency: null, owner: null, company: null };
const SCOPE_RANK = { OWN: 0, TEAM: 1, COMPANY: 2 } as const;

/** The narrower of two scopes; undefined when either is missing. */
function narrower(
  a: PermissionScope | undefined,
  b: PermissionScope | undefined,
): PermissionScope | undefined {
  if (!a || !b) return undefined;
  return SCOPE_RANK[a] <= SCOPE_RANK[b] ? a : b;
}

const isCurrency = (value: string) => /^[A-Z]{3}$/.test(value);

function parseSize(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.some((o) => o === n) ? n : DEFAULT_PAGE_SIZE;
}

/**
 * `/billing/tax-invoices`, "Tax invoices": every live tax invoice (not voided) in the reader's
 * scope, newest first, with a total per currency. It is the list behind the Money report's
 * "Invoiced" figures, so the totals and the count match them. A row opens its billing period.
 * Dates, currencies, owner, company and page live in the URL.
 */
export function TaxInvoicesManagement() {
  const router = useRouter();
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();

  // The list's real reach is the narrower of the Billing and Deals scopes.
  const scope = me?.isSuperAdmin
    ? "COMPANY"
    : narrower(me?.permissions.BILLING?.scope, me?.permissions.DEALS?.scope);
  const showOwnerFilter = scope !== undefined && scope !== "OWN";
  const myId = me?.user.id;

  const read = (params: URLSearchParams) => ({
    issued: readDateRange(params.get("issued")),
    currencies: parseListParam(params.get("currency"), isCurrency),
    owners: showOwnerFilter ? parseListParam(params.get("owner"), isUuid) : [],
    companies: parseListParam(params.get("company"), isUuid),
  });
  const filters = read(searchParams);
  const filterValues = read(latestParams);
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const currencyOptions = useListCurrencyOptionsQuery();

  const params = {
    issuedFrom: filters.issued.from || undefined,
    issuedTo: filters.issued.to || undefined,
    currencies: joinListParam(filters.currencies),
    ownerIds: joinListParam(filters.owners),
    accountIds: joinListParam(filters.companies),
  };
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListTaxInvoicesQuery({ ...params, page, limit: pageSize });
  const summary = useGetTaxInvoicesSummaryQuery(params);

  const names = useSelectedFilterNames({
    module: "BILLING",
    owners: filterValues.owners,
    tags: [],
    myId,
    rows: (data?.items ?? []).map((t) => ({
      owner: { ...t.deal.owner, isActive: t.deal.owner.active ?? true },
      tags: [],
    })),
  });
  const fields = {
    currency: listFieldHandlers(setParams, "currency", { accept: isCurrency }),
    company: listFieldHandlers(setParams, "company", { accept: isUuid }),
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
  };

  const count =
    (filterValues.issued.from || filterValues.issued.to ? 1 : 0) +
    (filterValues.currencies.length > 0 ? 1 : 0) +
    (filterValues.owners.length > 0 ? 1 : 0) +
    (filterValues.companies.length > 0 ? 1 : 0);
  const clearFilters = () => setParams({ ...CLEAR_FILTERS, page: null });
  // A company is chosen from a report's link, not from a picker here, so its chip names it from
  // the rows when it can and otherwise says how many companies are chosen.
  const companyName = (id: string): string =>
    data?.items.find((t) => t.client.id === id)?.client.name ??
    (filterValues.companies.length === 1 ? "1 company" : "A company");

  const chips: FilterChip[] = [
    ...listFilterChips({
      key: "company",
      label: "Company",
      values: filterValues.companies,
      nameOf: companyName,
      ...fields.company,
    }),
    ...(filterValues.issued.from || filterValues.issued.to
      ? [
          {
            key: "issued",
            label: `Issued ${dateRangeText(filterValues.issued.from, filterValues.issued.to)}`,
            onRemove: () => setParams({ issued: null, page: null }),
          },
        ]
      : []),
    ...listFilterChips({
      key: "currency",
      label: "Currency",
      values: filterValues.currencies,
      nameOf: (v) => v,
      ...fields.currency,
    }),
    ...listFilterChips({
      key: "owner",
      label: "Deal owner",
      values: filterValues.owners,
      nameOf: names.ownerName,
      ...fields.owner,
    }),
  ];

  const toolbar = (
    <>
      <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
        <div className="px-4 py-2.5 lg:px-6">
          <ListToolbar
            refreshLabel="Refresh tax invoices"
            onRefresh={() => {
              void refetch();
              void summary.refetch();
            }}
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
          <DateRangeFilter
            title="Issued between"
            verb="Issued"
            param="issued"
            from={filterValues.issued.from}
            to={filterValues.issued.to}
            setParams={setParams}
          />
          <MultiFilterSelect
            label="Currency"
            allLabel="All currencies"
            options={(currencyOptions.data?.active ?? []).map((code) => ({
              value: code,
              label: code,
            }))}
            selected={filterValues.currencies}
            nameOf={(v) => v}
            onToggle={fields.currency.onToggle}
            onClear={fields.currency.onClear}
          />
          {showOwnerFilter ? (
            <OwnerFilterSelect
              module="BILLING"
              label="Deal owner"
              selected={filterValues.owners}
              myId={myId}
              nameOf={names.ownerName}
              onToggle={fields.owner.onToggle}
              onClear={fields.owner.onClear}
            />
          ) : null}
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

  const totals = summary.data?.byCurrency ?? [];
  const strip = summary.isLoading ? (
    <div aria-busy="true" aria-label="Loading totals" className="px-4 py-3 lg:px-6">
      <Skeleton className="h-5 w-2/3" />
    </div>
  ) : summary.isError && !summary.data ? (
    <div className="flex flex-wrap items-center gap-3 border-b border-border/60 px-4 py-3 text-sm lg:px-6">
      <p role="alert" className="text-destructive">
        The totals could not be loaded.
      </p>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="max-md:h-11"
        disabled={summary.isFetching}
        onClick={() => void summary.refetch()}
      >
        Try again
      </Button>
    </div>
  ) : totals.length > 0 ? (
    <ul
      aria-label="Invoiced by currency"
      className="flex flex-wrap gap-x-6 gap-y-1 border-b border-border/60 px-4 py-3 text-sm lg:px-6"
    >
      {totals.map((t) => (
        <li key={t.currency} className="tabular-nums">
          <span className="font-medium">{formatMoney(t.total, t.currency)}</span>{" "}
          <span className="text-muted-foreground">
            net {formatMoney(t.net, t.currency)} + VAT {formatMoney(t.vat, t.currency)}, from{" "}
            {t.invoices} {t.invoices === 1 ? "invoice" : "invoices"}
          </span>
        </li>
      ))}
    </ul>
  ) : null;

  const pastEnd = Boolean(
    currentData && currentData.items.length === 0 && currentData.total > 0,
  );
  const filtered = count > 0;
  const rowHref = (row: TaxInvoiceListRow) => `/billing?cycle=${row.billingCycleId}`;
  let content;
  if (isLoading || (pastEnd && !isError)) {
    content = (
      <div
        aria-busy="true"
        aria-label="Loading tax invoices"
        className="flex flex-col gap-2 p-4 lg:p-6"
      >
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  } else if (isError && !data) {
    content = (
      <div className="flex flex-col gap-3 p-4 lg:p-6">
        <Alert variant="destructive">
          <AlertTitle>Tax invoices could not be loaded</AlertTitle>
          <AlertDescription>Something went wrong. Try again.</AlertDescription>
        </Alert>
        <div>
          <Button
            variant="secondary"
            className="max-md:h-11"
            onClick={() => void refetch()}
            disabled={isFetching}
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
          {filtered ? "No tax invoices match these filters." : "No tax invoices yet."}
        </p>
        {filtered ? (
          <Button variant="secondary" className="max-md:h-11" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : null}
      </div>
    );
  } else if (data) {
    content = (
      <div
        role="region"
        tabIndex={0}
        aria-label="Tax invoices table"
        className="min-h-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-1 [&_[data-slot=table-container]]:overflow-visible! max-md:[&_td]:py-3"
      >
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className={cn(HEAD, EDGE_START)}>Issued on</TableHead>
              <TableHead className={HEAD}>Number</TableHead>
              <TableHead className={HEAD}>Company</TableHead>
              <TableHead className={HEAD}>Deal</TableHead>
              <TableHead className={cn(HEAD, "text-end")}>Net</TableHead>
              <TableHead className={cn(HEAD, "text-end")}>VAT</TableHead>
              <TableHead className={cn(HEAD, "text-end")}>Total</TableHead>
              <TableHead className={cn(HEAD, EDGE_END)}>Deal owner</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.map((row) => (
              <TableRow
                key={row.id}
                className="h-12 cursor-pointer border-border/60 hover:bg-muted/40"
                onClick={() => router.push(rowHref(row))}
              >
                <TableCell className={cn("py-0 whitespace-nowrap", EDGE_START)}>
                  <Link
                    href={rowHref(row)}
                    className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <time dateTime={row.issueDate}>{shortDay(row.issueDate)}</time>
                    <span className="sr-only">, open its billing period</span>
                  </Link>
                </TableCell>
                <TableCell className="py-1 whitespace-nowrap">{row.invoiceNumber}</TableCell>
                <TableCell className="py-1">
                  <span className="block max-w-56 truncate font-medium">
                    {row.client.name ?? "Hidden company"}
                  </span>
                </TableCell>
                <TableCell className="py-1">
                  <span title={row.deal.title} className="block max-w-56 truncate">
                    {row.deal.title}
                  </span>
                </TableCell>
                <TableCell className="py-0 text-end">
                  <MoneyValue amount={row.subtotal} currency={row.currency} interval="ONE_TIME" />
                </TableCell>
                <TableCell className="py-0 text-end">
                  <MoneyValue amount={row.vatAmount} currency={row.currency} interval="ONE_TIME" />
                </TableCell>
                <TableCell className="py-0 text-end font-medium">
                  <MoneyValue amount={row.total} currency={row.currency} interval="ONE_TIME" />
                </TableCell>
                <TableCell className={cn("py-0", EDGE_END)}>
                  <span title={row.deal.owner.name} className="block max-w-40 truncate">
                    {row.deal.owner.name}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  } else {
    content = null;
  }

  return (
    <ListPageLayout toolbar={toolbar} footer={footer} stickyToolbar>
      {strip}
      {content}
    </ListPageLayout>
  );
}
