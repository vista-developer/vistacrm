"use client";

import { useState, type ReactNode } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ListPagination } from "@/components/common/ListPagination";
import { industryLabel } from "@/lib/constants";
import { countryName } from "@/lib/countries";
import { useGetAccountHistoryQuery } from "@/store/api/accountsApi";
import { useGetContactHistoryQuery } from "@/store/api/contactsApi";
import { useGetDealHistoryQuery } from "@/store/api/dealsApi";
import {
  BILLING_INTERVAL_LABEL,
  DEAL_LOST_REASON_LABEL,
  NO_COMPANY_ACCESS,
  NO_CONTACT_ACCESS,
  formatDay,
} from "@/lib/deals";
import { formatAmount } from "@/lib/money";
import { cn } from "@/lib/utils";
import { LEAD_STATUS_LABEL, LEAD_UNQUALIFIED_REASON_LABEL } from "@/lib/leads";
import type {
  HistoryItem,
  HistoryValue,
  ReassignEntity,
  UserRef,
} from "@/types";

const LABELS: Record<ReassignEntity, Record<string, string>> = {
  ACCOUNTS: {
    name: "Name",
    website: "Website",
    phone: "Phone",
    trn: "TRN",
    tradeLicenseNumber: "Trade license number",
    status: "Status",
    industry: "Industry",
    size: "Company size",
    addressLine1: "Address line 1",
    addressLine2: "Address line 2",
    city: "City",
    region: "State or emirate",
    postalCode: "Postal code",
    country: "Country",
    parentAccountId: "Parent company",
    tags: "Tags",
  },
  CONTACTS: {
    firstName: "First name",
    lastName: "Last name",
    jobTitle: "Job title",
    email: "Email",
    phone: "Phone",
    accountId: "Company",
    isPrimary: "Primary contact",
    isBillingContact: "Billing contact",
    tags: "Tags",
  },
  LEADS: {
    name: "Name",
    companyName: "Company",
    jobTitle: "Job title",
    email: "Email",
    phone: "Phone",
    sourceId: "Source",
    requirement: "What they need",
    status: "Status",
    unqualifiedReason: "Reason",
    unqualifiedNote: "Reason note",
    tags: "Tags",
  },
  DEALS: {
    title: "Title",
    amount: "Value",
    currency: "Currency",
    billingInterval: "Billing period",
    expectedCloseDate: "Expected close date",
    accountId: "Company",
    primaryContactId: "Contact",
    stage: "Stage",
    lostReason: "Lost reason",
    lostNote: "Lost note",
    tags: "Tags",
  },
};

const ENTITY_NOUN: Record<ReassignEntity, string> = {
  ACCOUNTS: "company",
  CONTACTS: "contact",
  LEADS: "lead",
  DEALS: "deal",
};
const DELETED_NOUN = {
  ACCOUNT: "company",
  CONTACT: "contact",
  DEAL: "deal",
} as const;
const relativeDate = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const fullDate = new Intl.DateTimeFormat("en-AE", {
  dateStyle: "medium",
  timeStyle: "short",
});
const fieldNames = new Intl.ListFormat("en", { type: "conjunction" });
const deletedNames = new Intl.ListFormat("en-GB", { type: "conjunction" });

function timeLabel(at: string) {
  const minutes = Math.round((new Date(at).getTime() - Date.now()) / 60_000);
  if (Math.abs(minutes) < 1) return "Just now";
  if (Math.abs(minutes) < 60) return relativeDate.format(minutes, "minute");
  if (Math.abs(minutes) < 1440)
    return relativeDate.format(Math.round(minutes / 60), "hour");
  if (Math.abs(minutes) < 43_200)
    return relativeDate.format(Math.round(minutes / 1440), "day");
  if (Math.abs(minutes) < 525_600)
    return relativeDate.format(Math.round(minutes / 43_200), "month");
  return relativeDate.format(Math.round(minutes / 525_600), "year");
}

function who(person: UserRef | null, fallback: string) {
  return person
    ? `${person.name}${person.isActive ? "" : " (inactive)"}`
    : fallback;
}

function display(field: string, value: HistoryValue, hidden?: true) {
  if (hidden)
    return field === "primaryContactId" ? NO_CONTACT_ACCESS : NO_COMPANY_ACCESS;
  if (value === null || value === "") return "Empty";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ") || "Empty";
  if (field === "country") return countryName(value) ?? value;
  if (field === "industry") return industryLabel(value) ?? value;
  // Deal fields: words for the codes, the amount as a grouped number (currency and period are
  // separate entries of the same change).
  if (field === "billingInterval")
    return (
      BILLING_INTERVAL_LABEL[value as keyof typeof BILLING_INTERVAL_LABEL] ??
      value
    );
  if (field === "lostReason")
    return (
      DEAL_LOST_REASON_LABEL[value as keyof typeof DEAL_LOST_REASON_LABEL] ??
      value
    );
  if (field === "amount") return formatAmount(value);
  if (field === "expectedCloseDate" && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return formatDay(value);
  if (field === "status")
    return LEAD_STATUS_LABEL[value as keyof typeof LEAD_STATUS_LABEL] ?? value;
  if (field === "unqualifiedReason")
    return (
      LEAD_UNQUALIFIED_REASON_LABEL[
        value as keyof typeof LEAD_UNQUALIFIED_REASON_LABEL
      ] ?? value
    );
  return value;
}

export function HistoryEntry({
  row,
  entity,
  timeline,
}: {
  row: HistoryItem;
  entity: ReassignEntity;
  timeline?: { clock: string; marker: ReactNode };
}) {
  const [expanded, setExpanded] = useState(false);
  const actor = who(row.actor, "System");
  const from = who(row.fromOwner, "an unknown person");
  const to = who(row.toOwner, "an unknown person");
  const labels = LABELS[entity];
  const changes = row.changes.filter(({ field }) =>
    Object.hasOwn(labels, field),
  );
  const suffix =
    row.via === "COMPANY"
      ? " together with its company"
      : row.via === "HANDOVER"
        ? ` when ${row.fromOwner?.name ?? "the previous assignee"}'s records were moved`
        : "";
  const file = row.fileName ?? "a file";
  const verb =
    row.action === "CONVERTED"
      ? "converted this lead"
      : row.action === "CONVERSION_UNDONE"
        ? `undid the conversion${
            row.deletedKinds.length
              ? ` and deleted ${deletedNames.format(
                  (["ACCOUNT", "CONTACT", "DEAL"] as const)
                    .filter((kind) => row.deletedKinds.includes(kind))
                    .map((kind, i) => `${i === 0 ? "the " : ""}${DELETED_NOUN[kind]}`),
                )}`
              : ""
          }`
        : row.action === "NOTE_EDITED"
        ? "edited a note"
        : row.action === "NOTE_DELETED"
          ? "deleted a note"
          : row.action === "FILE_ADDED"
            ? `added the file ${file}`
            : row.action === "FILE_DELETED"
              ? `deleted the file ${file}`
              : row.action === "REASSIGNED"
                ? `changed the assignment from ${from} to ${to}${suffix}`
                : row.action === "UPDATED"
                  ? `edited ${fieldNames.format(changes.map(({ field }) => labels[field]))}`
                  : `${row.action.toLowerCase()} this ${ENTITY_NOUN[entity]}`;

  return (
    <li
      className={cn(
        "grid min-w-0 gap-2 py-3",
        timeline &&
          "relative grid-cols-[2rem_minmax(0,1fr)] gap-x-2.5 sm:grid-cols-[4.5rem_2rem_minmax(0,1fr)] sm:gap-x-3",
      )}
    >
      {timeline && (
        <>
          <time
            dateTime={row.at}
            className="hidden self-start pt-1.5 text-end text-xs whitespace-nowrap tabular-nums text-muted-foreground sm:block"
          >
            {timeline.clock}
          </time>
          <div
            aria-hidden="true"
            className="relative grid size-8 place-items-center rounded-full border border-border bg-card text-muted-foreground"
          >
            {timeline.marker}
          </div>
        </>
      )}
      <div className="grid min-w-0 gap-2">
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <p className="min-w-0 flex-1 wrap-anywhere">
            <span className="font-medium">{actor}</span> {verb}
          </p>
          {timeline ? (
            <time
              dateTime={row.at}
              className="text-xs whitespace-nowrap tabular-nums text-muted-foreground sm:hidden"
            >
              {timeline.clock}
            </time>
          ) : (
            <time
              className="text-sm whitespace-nowrap text-muted-foreground"
              dateTime={row.at}
              title={fullDate.format(new Date(row.at))}
            >
              {timeLabel(row.at)}
            </time>
          )}
        </div>
        {changes.length ? (
          <dl className="grid gap-1 text-sm text-muted-foreground">
            {(expanded ? changes : changes.slice(0, 4)).map((change) => (
              <div
                key={change.field}
                className="flex flex-wrap gap-x-2 wrap-anywhere"
              >
                <dt className="font-medium">{labels[change.field]}</dt>
                <dd className="min-w-0">
                  <span className="sr-only">from </span>
                  {display(change.field, change.from, change.fromHidden)}
                  <span aria-hidden="true"> → </span>
                  <span className="sr-only"> to </span>
                  <span className="text-foreground">
                    {display(change.field, change.to, change.toHidden)}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        {changes.length > 4 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-start"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "Show less" : "Show all"}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function RecordHistory({
  id,
  entity,
}: {
  id: string;
  entity: Exclude<ReassignEntity, "LEADS">;
}) {
  const [page, setPage] = useState(1);
  const account = useGetAccountHistoryQuery(
    entity === "ACCOUNTS" ? { id, page } : skipToken,
    { refetchOnMountOrArgChange: true },
  );
  const contact = useGetContactHistoryQuery(
    entity === "CONTACTS" ? { id, page } : skipToken,
    { refetchOnMountOrArgChange: true },
  );
  const deal = useGetDealHistoryQuery(
    entity === "DEALS" ? { id, page } : skipToken,
    { refetchOnMountOrArgChange: true },
  );
  const {
    currentData: data,
    isError,
    isFetching,
    refetch,
  } = entity === "ACCOUNTS" ? account : entity === "CONTACTS" ? contact : deal;
  if (isError)
    return (
      <div className="grid justify-items-start gap-3">
        <Alert variant="destructive">
          <AlertDescription>Failed to load history.</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" onClick={() => void refetch()}>
          Retry
        </Button>
      </div>
    );
  if (!data)
    return (
      <div className="grid gap-3" aria-busy="true" aria-label="Loading history">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-5 w-1/2" />
      </div>
    );
  if (!data.total)
    return (
      <p className="text-sm text-muted-foreground">
        No changes recorded yet. Changes made before History was added are not
        shown.
      </p>
    );
  return (
    <div className="grid min-w-0 gap-3">
      <ol className="divide-y divide-border/60">
        {data.items.map((row) => (
          <HistoryEntry key={row.id} entity={entity} row={row} />
        ))}
      </ol>
      <ListPagination
        page={data.page}
        limit={data.limit}
        total={data.total}
        isFetching={isFetching}
        onPageChange={setPage}
      />
    </div>
  );
}
