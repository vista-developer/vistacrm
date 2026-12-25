"use client";

import { PersonChip } from "@/components/common/PersonChip";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Archive02Icon, MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TagBadge } from "@/components/common/TagBadge";
import { LeadContactActions } from "@/components/leads/LeadContactActions";
import type { LeadFormField } from "@/components/leads/LeadFormSheet";
import { KeepWithOwnerButton } from "@/components/leads/KeepWithOwnerButton";
import { LeadStatusPath } from "@/components/leads/LeadStatusPath";
import { NeedsAssigningBadge } from "@/components/leads/NeedsAssigningBadge";
import type { LeadClosedStatus, LeadPathStatus } from "@/lib/leads";
import { fullDateTime, relativeTime } from "@/lib/relative-time";
import type { LeadDetail } from "@/types";

const missingFields: {
  key: LeadFormField;
  label: string;
  missing: (lead: LeadDetail) => boolean;
}[] = [
  { key: "phone", label: "phone", missing: (lead) => !lead.phone },
  { key: "email", label: "email", missing: (lead) => !lead.email },
  {
    key: "companyName",
    label: "company",
    missing: (lead) => !lead.companyName,
  },
  { key: "jobTitle", label: "job title", missing: (lead) => !lead.jobTitle },
  { key: "sourceId", label: "source", missing: (lead) => !lead.source },
];

export function LeadHeader({
  lead,
  hint,
  statusBusy,
  unarchiving,
  onStartPlan,
  onEdit,
  onConvert,
  onReassign,
  onUndoConversion,
  onArchive,
  onUnarchive,
  onContact,
  onChangeStatus,
  onUnqualify,
}: {
  lead: LeadDetail;
  hint: string;
  statusBusy: boolean;
  unarchiving: boolean;
  /** Set when the plan can be started on this lead. */
  onStartPlan?: () => void;
  onEdit: (field?: LeadFormField) => void;
  onConvert?: () => void;
  onReassign: () => void;
  onUndoConversion: () => void;
  onArchive: () => void;
  onUnarchive: () => void;
  onContact: () => void;
  onChangeStatus: (status: LeadPathStatus) => void;
  onUnqualify: (to: LeadClosedStatus) => void;
}) {
  const { actions } = lead;
  const missing = missingFields.filter((field) => field.missing(lead));
  const role =
    lead.jobTitle && lead.companyName
      ? `${lead.jobTitle} at ${lead.companyName}`
      : (lead.jobTitle ?? lead.companyName);
  return (
    <ContentSurface className="grid min-w-0 gap-4" aria-labelledby="lead-heading">
      {lead.archivedAt && (
        <Alert>
          <HugeiconsIcon icon={Archive02Icon} aria-hidden="true" />
          <AlertTitle>This lead is archived</AlertTitle>
          <AlertDescription>
            {actions.reassign
              ? "You can still reassign it. Unarchive it to edit other details."
              : "Unarchive it to edit, add notes or upload files."}
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <h2
            id="lead-heading"
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight wrap-anywhere outline-none"
          >
            {lead.name}
          </h2>
          {role && <p className="mt-1 text-base wrap-anywhere">{role}</p>}
          <p className="mt-2 text-sm wrap-anywhere text-muted-foreground">
            {lead.source && <>From {lead.source.name} · </>}
            <time
              dateTime={lead.createdAt}
              title={fullDateTime(lead.createdAt)}
            >
              {relativeTime(lead.createdAt)}
            </time>
            {" · "}Assigned to{" "}
            <PersonChip
              person={lead.owner}
              className="inline-flex align-middle"
            />
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs wrap-anywhere text-muted-foreground">
            {lead.createdBy
              ? `Added by ${lead.createdBy.name}`
              : "Added automatically"}
            {lead.needsAssigning ? <NeedsAssigningBadge /> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {actions.keepOwner && (
            <KeepWithOwnerButton leadId={lead.id} ownerName={lead.owner.name} />
          )}
          {onConvert && (
            <Button
              id="lead-convert"
              type="button"
              size="sm"
              onClick={onConvert}
            >
              Convert lead
            </Button>
          )}
          <ButtonGroup>
          {actions.edit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onEdit()}
            >
              Edit
            </Button>
          )}
          {(onStartPlan ||
            actions.reassign ||
            actions.undoConversion ||
            actions.archive ||
            actions.unarchive) && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Lead options"
                  />
                }
              >
                <HugeiconsIcon icon={MoreHorizontalIcon} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onStartPlan && (
                  <DropdownMenuItem onClick={onStartPlan}>
                    Start follow-up plan
                  </DropdownMenuItem>
                )}
                {actions.reassign && (
                  <DropdownMenuItem onClick={onReassign}>
                    Reassign
                  </DropdownMenuItem>
                )}
                {actions.undoConversion && (
                  <DropdownMenuItem onClick={onUndoConversion}>
                    Undo conversion
                  </DropdownMenuItem>
                )}
                {actions.archive && (
                  <DropdownMenuItem variant="destructive" onClick={onArchive}>
                    Archive
                  </DropdownMenuItem>
                )}
                {actions.unarchive && (
                  <DropdownMenuItem
                    disabled={unarchiving}
                    onClick={onUnarchive}
                  >
                    Unarchive
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          </ButtonGroup>
        </div>
      </div>
      {lead.conversion &&
        (lead.conversion.account ||
          lead.conversion.contact ||
          lead.conversion.deal) && (
          <div className="flex min-w-0 flex-wrap items-center gap-2 pt-1 text-sm">
            {lead.conversion.account && (
              <Button
                variant="outline"
                size="sm"
                className="max-w-full min-w-0"
                nativeButton={false}
                render={
                  <Link href={`/companies/${lead.conversion.account.id}`} />
                }
              >
                <span className="shrink-0">View company</span>
                <span
                  className="min-w-0 max-w-48 truncate text-muted-foreground"
                  title={lead.conversion.account.name}
                >
                  {lead.conversion.account.name}
                </span>
              </Button>
            )}
            {lead.conversion.deal && (
              <Button
                variant="outline"
                size="sm"
                className="max-w-full min-w-0"
                nativeButton={false}
                render={<Link href={`/deals/${lead.conversion.deal.id}`} />}
              >
                <span className="shrink-0">View deal</span>
                <span
                  className="min-w-0 max-w-48 truncate text-muted-foreground"
                  title={lead.conversion.deal.name}
                >
                  {lead.conversion.deal.name}
                </span>
              </Button>
            )}
            {lead.conversion.contact && (
              <Button
                variant="outline"
                size="sm"
                className="max-w-full min-w-0"
                nativeButton={false}
                render={
                  <Link href={`/contacts/${lead.conversion.contact.id}`} />
                }
              >
                <span className="shrink-0">View contact</span>
                <span
                  className="min-w-0 max-w-48 truncate text-muted-foreground"
                  title={lead.conversion.contact.name}
                >
                  {lead.conversion.contact.name}
                </span>
              </Button>
            )}
          </div>
        )}
      {lead.tags.length > 0 && (
        <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
          {lead.tags.map((tag) => (
            <li key={tag.id}>
              <TagBadge tag={tag} />
            </li>
          ))}
        </ul>
      )}
      {(lead.phone || lead.email) && (
        <LeadContactActions lead={lead} onContact={onContact} />
      )}
      {actions.edit && missing.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ms-3 h-auto min-h-8 max-w-full justify-self-start text-start whitespace-normal"
          onClick={() => onEdit(missing[0].key)}
        >
          Add missing details: {missing.map(({ label }) => label).join(", ")}
        </Button>
      )}
      <LeadStatusPath
        lead={lead}
        hint={hint}
        busy={statusBusy}
        onChange={onChangeStatus}
        onUnqualify={onUnqualify}
      />
    </ContentSurface>
  );
}
