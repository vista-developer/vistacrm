"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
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
import { DatePicker, parseDay } from "@/components/common/DatePicker";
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
  type SetParams,
} from "@/lib/list-params";
import { formatMoney } from "@/lib/money";
import { PAYMENT_METHOD_LABEL } from "@/lib/proformas";
import { cn } from "@/lib/utils";
import { useGetMeQuery } from "@/store/api/authApi";
import {
  useGetPaymentsSummaryQuery,
  useListPaymentsQuery,
} from "@/store/api/billingApi";
import type { PaymentListRow, PaymentSource, PermissionScope } from "@/types";

const DEFAULT_PAGE_SIZE = 25;
const NOUN = { singular: "payment", plural: "payments" };
const CLEAR_FILTERS = { paid: null, currency: null, owner: null, company: null };
const PAID_PATTERN = /^(\d{4}-\d{2}-\d{2})?\.\.(\d{4}-\d{2}-\d{2})?$/;

const SOURCE_LABEL: Record<PaymentSource, string> = {
  MANUAL: "Recorded by hand",
  PROFORMA_MARK: "Marked paid on a proforma",
  ONLINE: "Paid online",
};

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

/** `?paid=FROM..TO` (either end may be empty). Bad dates, or an end before the start, are dropped. */
function readPaid(raw: string | null): { from: string; to: string } {
  const match = PAID_PATTERN.exec(raw ?? "");
  const from = match?.[1] && parseDay(match[1]) ? match[1] : "";
  const to = match?.[2] && parseDay(match[2]) ? match[2] : "";
  if (from && to && to < from) return { from: "", to: "" };
  return { from, to };
}

const writePaid = (from: string, to: string): string | null =>
  from || to ? `${from}..${to}` : null;

function paidText(from: string, to: string): string {
  const start = parseDay(from);
  const end = parseDay(to);
  if (start && end) {
    return start.getFullYear() === end.getFullYear()
      ? `${format(start, "d MMM")} – ${format(end, "d MMM yyyy")}`
      : `${format(start, "d MMM yyyy")} – ${format(end, "d MMM yyyy")}`;
  }
  if (start) return `from ${format(start, "d MMM yyyy")}`;
  if (end) return `until ${format(end, "d MMM yyyy")}`;
  return "";
}

/** Two date fields in one filter cell: payments received from one day to another, both included. */
function PaidBetween({
  from,
  to,
  setParams,
}: {
  from: string;
  to: string;
  setParams: SetParams;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      className="flex min-w-0 flex-col gap-1.5 sm:col-span-2"
    >
      <span id={`${id}-title`} className="text-xs text-muted-foreground">
        Paid between
      </span>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={`${id}-from`} className="sr-only">
            Paid from
          </Label>
          <DatePicker
            id={`${id}-from`}
            label="Paid from"
            placeholder="From"
            value={from}
            max={to || undefined}
            onChange={(next) => setParams({ paid: writePaid(next, to), page: null })}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={`${id}-to`} className="sr-only">
            Paid until
          </Label>
          <DatePicker
            id={`${id}-to`}
            label="Paid until"
            placeholder="Until"
            value={to}
            min={from || undefined}
            onChange={(next) => setParams({ paid: writePaid(from, next), page: null })}
          />
        </div>
      </div>
    </div>
  );
}

/** Where a payment leads: its billing period, or the deal while it waits for a set-up. */
function paymentHref(row: PaymentListRow): string {
  return row.billingCycleId
    ? `/billing?cycle=${row.billingCycleId}`
    : `/deals/${row.deal.id}`;
}

/**
 * `/billing/payments`, "Payments received": every live payment (not voided, not a test) in the
 * reader's scope, newest first, with a total per currency. It is the list behind the dashboard's
 * "Money received" figures, so the totals and the count match them. A row opens its billing
 * period, or its deal while the payment still waits for a set-up. Dates, currencies, owner and
 * page live in the URL.
 */
export function PaymentsManagement() {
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
    paid: readPaid(params.get("paid")),
    currencies: parseListParam(params.get("currency"), isCurrency),
    owners: showOwnerFilter ? parseListParam(params.get("owner"), isUuid) : [],
    companies: parseListParam(params.get("company"), isUuid),
  });
  const filters = read(searchParams);
  const filterValues = read(latestParams);
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));
  const [filtersOpen, setFiltersOpen] = useState(false);

  const base = {
    paidFrom: filters.paid.from || undefined,
    paidTo: filters.paid.to || undefined,
    ownerIds: joinListParam(filters.owners),
    accountIds: joinListParam(filters.companies),
  };
  const currencies = joinListParam(filters.currencies);
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListPaymentsQuery({ ...base, currencies, page, limit: pageSize });
  const summary = useGetPaymentsSummaryQuery({ ...base, currencies });
  // Without the currency filter, so the picker still lists every currency in the range.
  const everyCurrency = useGetPaymentsSummaryQuery(base);

  const currencyOptions = (everyCurrency.data?.byCurrency ?? []).map((c) => ({
    value: c.currency,
    label: c.currency,
  }));
  const names = useSelectedFilterNames({
    module: "BILLING",
    owners: filterValues.owners,
    tags: [],
    myId,
    rows: (data?.items ?? []).map((p) => ({
      owner: { ...p.deal.owner, isActive: true },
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
    (filterValues.paid.from || filterValues.paid.to ? 1 : 0) +
    (filterValues.currencies.length > 0 ? 1 : 0) +
    (filterValues.owners.length > 0 ? 1 : 0) +
    (filterValues.companies.length > 0 ? 1 : 0);
  const clearFilters = () => setParams({ ...CLEAR_FILTERS, page: null });
  // A company is chosen from the dashboard's links, not from a picker here, so its chip names it
  // from the rows when it can and otherwise says how many companies are chosen.
  const companyName = (id: string): string =>
    data?.items.find((p) => p.client.id === id)?.client.name ??
    (filterValues.companies.length === 1 ? "1 company" : "A company");

  const chips: FilterChip[] = [
    ...listFilterChips({
      key: "company",
      label: "Company",
      values: filterValues.companies,
      nameOf: companyName,
      ...fields.company,
    }),
    ...(filterValues.paid.from || filterValues.paid.to
      ? [
          {
            key: "paid",
            label: `Paid ${paidText(filterValues.paid.from, filterValues.paid.to)}`,
            onRemove: () => setParams({ paid: null, page: null }),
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
            refreshLabel="Refresh payments"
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
          <PaidBetween
            from={filterValues.paid.from}
            to={filterValues.paid.to}
            setParams={setParams}
          />
          <MultiFilterSelect
            label="Currency"
            allLabel="All currencies"
            options={currencyOptions}
            selected={filterValues.currencies}
            nameOf={(v) => v}
            onToggle={fields.currency.onToggle}
            onClear={fields.currency.onClear}
          />
          {showOwnerFilter ? (
            <OwnerFilterSelect
              module="BILLING"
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
    <div
      aria-busy="true"
      aria-label="Loading totals"
      className="px-4 py-3 lg:px-6"
    >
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
      aria-label="Money received by currency"
      className="flex flex-wrap gap-x-6 gap-y-1 border-b border-border/60 px-4 py-3 text-sm lg:px-6"
    >
      {totals.map((t) => (
        <li key={t.currency} className="tabular-nums">
          <span className="font-medium">{formatMoney(t.amount, t.currency)}</span>{" "}
          <span className="text-muted-foreground">
            from {t.payments} {t.payments === 1 ? "payment" : "payments"}
          </span>
        </li>
      ))}
    </ul>
  ) : null;

  const pastEnd = Boolean(
    currentData && currentData.items.length === 0 && currentData.total > 0,
  );
  const filtered = count > 0;
  let content;
  if (isLoading || (pastEnd && !isError)) {
    content = (
      <div
        aria-busy="true"
        aria-label="Loading payments"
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
          <AlertTitle>Payments could not be loaded</AlertTitle>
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
          {filtered ? "No payments match these filters." : "No payments received yet."}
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
        aria-label="Payments received table"
        className="min-h-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-1 [&_[data-slot=table-container]]:overflow-visible! max-md:[&_td]:py-3"
      >
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className={cn(HEAD, EDGE_START)}>Paid on</TableHead>
              <TableHead className={HEAD}>Company</TableHead>
              <TableHead className={HEAD}>Deal</TableHead>
              <TableHead className={cn(HEAD, "text-end")}>Amount</TableHead>
              <TableHead className={HEAD}>How</TableHead>
              <TableHead className={cn(HEAD, EDGE_END)}>Deal owner</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.map((row) => (
              <TableRow
                key={row.id}
                className="h-12 cursor-pointer border-border/60 hover:bg-muted/40"
                onClick={() => router.push(paymentHref(row))}
              >
                <TableCell className={cn("py-0 whitespace-nowrap", EDGE_START)}>
                  <Link
                    href={paymentHref(row)}
                    className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <time dateTime={row.paidOn}>{shortDay(row.paidOn)}</time>
                    <span className="sr-only">
                      {row.billingCycleId ? ", open its billing period" : ", open its deal"}
                    </span>
                  </Link>
                </TableCell>
                <TableCell className="py-1">
                  <span className="block max-w-56 truncate font-medium">
                    {row.client.name ?? "Hidden company"}
                  </span>
                </TableCell>
                <TableCell className="py-1">
                  <span title={row.deal.title} className="block max-w-56 truncate">
                    {row.deal.title}
                  </span>
                  {row.billingCycleId === null ? (
                    <span className="block text-xs text-muted-foreground">
                      Not on a bill yet
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="py-0 text-end">
                  <MoneyValue
                    amount={row.amount}
                    currency={row.currency}
                    interval="ONE_TIME"
                  />
                </TableCell>
                <TableCell className="py-1">
                  <span className="block whitespace-nowrap">
                    {PAYMENT_METHOD_LABEL[row.method]}
                  </span>
                  <span className="block text-xs whitespace-nowrap text-muted-foreground">
                    {SOURCE_LABEL[row.source]}
                  </span>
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
