"use client";

import { UserAvatar } from "@/components/common/UserAvatar";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { TimelineRow } from "@/components/activities/TimelineRow";
import { industryLabel } from "@/lib/constants";
import { countryName } from "@/lib/countries";
import {
  BILLING_INTERVAL_LABEL,
  DEAL_LOST_REASON_LABEL,
  NO_COMPANY_ACCESS,
  NO_CONTACT_ACCESS,
  formatDay,
} from "@/lib/deals";
import { formatAmount } from "@/lib/money";
import { LEAD_STATUS_LABEL, LEAD_UNQUALIFIED_REASON_LABEL } from "@/lib/leads";
import type {
  FileKind,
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
    isDocumentsContact: "Sends documents",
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
    vatMode: "VAT",
    catalogItem: "Service or package",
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
const fieldNames = new Intl.ListFormat("en", { type: "conjunction" });
const deletedNames = new Intl.ListFormat("en-GB", { type: "conjunction" });

function who(person: UserRef | null, fallback: string) {
  return person
    ? `${person.name}${person.isActive ? "" : " (inactive)"}`
    : fallback;
}

function display(field: string, value: HistoryValue, hidden?: true) {
  if (hidden)
    return field === "primaryContactId" ? NO_CONTACT_ACCESS : NO_COMPANY_ACCESS;
  if (field === "catalogItem" && value === null) return "none";
  if (value === null || value === "") return "Empty";
  if (typeof value === "object" && !Array.isArray(value)) return value.name;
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
  if (field === "vatMode") return value === "INCLUDED" ? "included" : "added";
  // Old rows hold "SERVICE:<id>" or "PACKAGE:<id>" (no name); new rows hold an object (above).
  if (field === "catalogItem")
    return value.startsWith("PACKAGE:") ? "a package" : "a service";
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

const ACTIVITY_NOUN = {
  NOTE: "a note",
  CALL: "a call",
  WHATSAPP: "a WhatsApp message",
  MEETING: "a meeting",
  EMAIL: "an email",
} as const;

const FILE_NOUN = {
  PDF: "a PDF",
  IMAGE: "an image",
  WORD: "a Word file",
  EXCEL: "an Excel file",
  CSV: "a CSV file",
} as const satisfies Record<FileKind, string>;

/** A record change, as one row of the activity timeline. */
export function HistoryEntry({
  row,
  entity,
  clock,
  marker,
}: {
  row: HistoryItem;
  entity: ReassignEntity;
  clock: string;
  marker: ReactNode;
}) {
  const activity = row.activityType
    ? ACTIVITY_NOUN[row.activityType]
    : "an entry";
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
  const file = row.fileKind ? FILE_NOUN[row.fileKind] : "a file";
  const verb =
    row.action === "CONVERTED"
      ? "converted this lead"
      : row.action === "CONVERSION_UNDONE"
        ? `undid the conversion${
            row.deletedKinds.length
              ? ` and deleted ${deletedNames.format(
                  (["ACCOUNT", "CONTACT", "DEAL"] as const)
                    .filter((kind) => row.deletedKinds.includes(kind))
                    .map(
                      (kind, i) =>
                        `${i === 0 ? "the " : ""}${DELETED_NOUN[kind]}`,
                    ),
                )}`
              : ""
          }`
        : row.action === "ACTIVITY_EDITED"
          ? `edited ${activity}`
          : row.action === "ACTIVITY_DELETED"
            ? `deleted ${activity}`
            : row.action === "FILE_ADDED"
              ? `added ${file}`
              : row.action === "FILE_RENAMED"
                ? `renamed ${file}`
                : row.action === "FILE_DELETED"
                  ? `deleted ${file}`
                  : row.action === "ASSIGNMENT_KEPT"
                    ? `kept this lead with ${row.toOwner?.name ?? row.fromOwner?.name ?? "its current owner"}`
                    : row.action === "REASSIGNED"
                    ? `changed the assignment from ${from} to ${to}${suffix}`
                    : row.action === "UPDATED"
                      ? `edited ${fieldNames.format(changes.map(({ field }) => labels[field]))}`
                      : `${row.action.toLowerCase()} this ${ENTITY_NOUN[entity]}`;

  return (
    <TimelineRow
      at={row.at}
      clock={clock}
      marker={marker}
      title={
        <p className="wrap-anywhere">
          {row.actor ? (
            <UserAvatar
              person={row.actor}
              size="sm"
              decorative
              className="mr-1.5 inline-flex align-middle"
            />
          ) : null}
          <span className="font-medium">{actor}</span> {verb}
        </p>
      }
    >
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
                  {change.field === "catalogItem" &&
                  typeof change.from === "string" &&
                  typeof change.to === "string" &&
                  change.from.split(":")[0] === change.to.split(":")[0]
                    ? `another ${change.to.startsWith("PACKAGE:") ? "package" : "service"}`
                    : display(change.field, change.to, change.toHidden)}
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
    </TimelineRow>
  );
}
