"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  Archive02Icon,
  MoreHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { DealSetUpAction } from "@/components/billing/SetUpClientButton";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Detail, NotSet } from "@/components/common/DetailFields";
import { MoneyValue } from "@/components/common/MoneyValue";
import { DealStagePath } from "@/components/deals/DealStagePath";
import { StageBadge } from "@/components/pipelines/StageBadge";
import {
  NO_COMPANY_ACCESS,
  NO_CONTACT_ACCESS,
  formatDay,
  isOverdue,
} from "@/lib/deals";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { cn } from "@/lib/utils";
import type { DealDetail, StageRef } from "@/types";

/**
 * Top of the deal page, one surface: what the deal is (title, stage), what it is worth (large),
 * who it is for and who has it, then the stage path.
 */
export function DealHeader({
  deal,
  stages,
  stageBusy,
  unarchiving,
  onEdit,
  onReassign,
  onArchive,
  onUnarchive,
  onChangeStage,
  onLose,
}: {
  deal: DealDetail;
  stages: StageRef[];
  stageBusy: boolean;
  unarchiving: boolean;
  onEdit: () => void;
  onReassign: () => void;
  onArchive: () => void;
  onUnarchive: () => void;
  onChangeStage: (stage: StageRef) => void;
  onLose: () => void;
}) {
  const { actions } = deal;
  const today = useCompanyToday();
  const overdue = isOverdue(
    deal.expectedCloseDate,
    deal.stage.type,
    Boolean(deal.archivedAt),
    today,
  );
  return (
    <ContentSurface className="grid min-w-0 gap-5" aria-labelledby="deal-heading">
      {deal.archivedAt ? (
        <Alert>
          <HugeiconsIcon icon={Archive02Icon} aria-hidden="true" />
          <AlertTitle>This deal is archived</AlertTitle>
          <AlertDescription>
            {actions.reassign
              ? "You can still reassign it. Unarchive it to edit or move it."
              : "Unarchive it to edit or move it."}
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <h2
            id="deal-heading"
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight wrap-anywhere outline-none"
          >
            {deal.title}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StageBadge name={deal.stage.name} type={deal.stage.type} />
            {deal.archivedAt ? <Badge variant="outline">Archived</Badge> : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <DealSetUpAction dealId={deal.id} />
          <ButtonGroup>
          {actions.edit ? (
            <Button type="button" variant="outline" size="sm" onClick={onEdit}>
              Edit
            </Button>
          ) : null}
          {actions.reassign || actions.archive || actions.unarchive ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Deal options"
                  />
                }
              >
                <HugeiconsIcon icon={MoreHorizontalIcon} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {actions.reassign ? (
                  <DropdownMenuItem onClick={onReassign}>
                    Reassign
                  </DropdownMenuItem>
                ) : null}
                {actions.archive ? (
                  <DropdownMenuItem variant="destructive" onClick={onArchive}>
                    Archive
                  </DropdownMenuItem>
                ) : null}
                {actions.unarchive ? (
                  <DropdownMenuItem
                    disabled={unarchiving}
                    onClick={onUnarchive}
                  >
                    Unarchive
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          </ButtonGroup>
        </div>
      </div>

      <p className="text-3xl font-semibold tracking-tight">
        <span className="sr-only">Value </span>
        <MoneyValue
          amount={deal.amount}
          currency={deal.currency}
          interval={deal.billingInterval}
          vatMode={deal.amount === null ? undefined : deal.vatMode}
          empty="No value yet"
          className={cn(deal.amount === null && "text-xl font-normal")}
        />
      </p>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
        <Detail label="Company">
          {deal.account ? (
            <span className="wrap-anywhere">
              <Link
                href={`/companies/${deal.account.id}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {deal.account.name}
              </Link>
              {deal.account.archived ? (
                <span className="text-muted-foreground"> (archived)</span>
              ) : null}
            </span>
          ) : (
            <span className="text-muted-foreground italic">
              {NO_COMPANY_ACCESS}
            </span>
          )}
        </Detail>
        <Detail label="Contact">
          {deal.contact ? (
            <span className="wrap-anywhere">
              <Link
                href={`/contacts/${deal.contact.id}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {deal.contact.name}
              </Link>
              {deal.contact.archived ? (
                <span className="text-muted-foreground"> (archived)</span>
              ) : null}
            </span>
          ) : deal.contactHidden ? (
            <span className="text-muted-foreground italic">
              {NO_CONTACT_ACCESS}
            </span>
          ) : (
            <NotSet />
          )}
        </Detail>
        <Detail label="Assigned to">
          {deal.owner.name}
          {deal.owner.isActive ? null : (
            <span className="text-muted-foreground"> (inactive)</span>
          )}
        </Detail>
        <Detail label="Expected close">
          {deal.expectedCloseDate ? (
            <span
              className={cn(
                "inline-flex items-center gap-1",
                overdue && "font-medium text-destructive",
              )}
            >
              {overdue ? (
                <HugeiconsIcon
                  icon={Alert02Icon}
                  strokeWidth={2}
                  aria-hidden
                  className="size-3.5"
                />
              ) : null}
              <time dateTime={deal.expectedCloseDate}>
                {formatDay(deal.expectedCloseDate)}
              </time>
              {overdue ? <span>(overdue)</span> : null}
            </span>
          ) : (
            <NotSet />
          )}
        </Detail>
      </dl>

      <DealStagePath
        deal={deal}
        stages={stages}
        busy={stageBusy}
        onChange={onChangeStage}
        onLose={onLose}
      />
    </ContentSurface>
  );
}
