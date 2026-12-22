"use client";

import { format } from "date-fns";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { DealEngagementCard } from "@/components/billing/DealEngagementCard";
import { RecordNotes } from "@/components/activities/RecordNotes";
import { RecordFollowUps } from "@/components/follow-ups/RecordFollowUps";
import { RecordFileDrop } from "@/components/files/RecordFileDrop";
import { RecordFiles } from "@/components/files/RecordFiles";
import { Detail, NotSet } from "@/components/common/DetailFields";
import { TagBadge } from "@/components/common/TagBadge";
import { DealLead } from "@/components/deals/DealLead";
import { DealStageHistory } from "@/components/deals/DealStageHistory";
import { MoneyValue } from "@/components/common/MoneyValue";
import { VatSplitLine } from "@/components/catalog/VatSplitLine";
import { usePermission } from "@/hooks/usePermission";
import type { RecordFiles as RecordFilesState } from "@/hooks/useRecordFiles";
import { BILLING_INTERVAL_LABEL, formatDay } from "@/lib/deals";
import { currencyName } from "@/lib/money";
import type { DealDetail } from "@/types";

/**
 * Details, the lead the deal came from and the stage history on the left, notes and files on the right. One
 * column on a phone.
 */
export function DealOverview({
  deal,
  files,
}: {
  deal: DealDetail;
  files: RecordFilesState;
}) {
  const canReadNotes = usePermission("ACTIVITIES", "view");
  const canAddNotes = usePermission("ACTIVITIES", "create");
  const canViewFollowUps = usePermission("TASKS", "view");
  const canViewLeads = usePermission("LEADS", "view");
  return (
    <RecordFileDrop
      files={files}
      className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]"
    >
      <div className="grid min-w-0 gap-4">
        <ContentSurface aria-label="Details" className="grid min-w-0 gap-5">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
            <Detail label="Value">
              <MoneyValue
                amount={deal.amount}
                currency={deal.currency}
                interval={deal.billingInterval}
                vatMode={deal.amount === null ? undefined : deal.vatMode}
                empty="No value yet"
              />
              {deal.netAmount !== null &&
              deal.vatAmount !== null &&
              deal.totalAmount !== null ? (
                <VatSplitLine
                  live={false}
                  split={{
                    net: deal.netAmount,
                    vat: deal.vatAmount,
                    total: deal.totalAmount,
                  }}
                  rate={deal.vatRate}
                  currency={deal.currency}
                  className="mt-0.5"
                />
              ) : null}
            </Detail>
            <Detail label="Service or package">
              {deal.catalogItem ? (
                <span className="wrap-anywhere">
                  {deal.catalogItem.name}
                  {deal.catalogItem.archived ? (
                    <span className="text-muted-foreground"> (archived)</span>
                  ) : null}
                </span>
              ) : (
                <span className="text-muted-foreground">None</span>
              )}
            </Detail>
            <Detail label="Currency">
              {deal.currency}
              <span className="text-muted-foreground">
                {" "}
                · {currencyName(deal.currency)}
              </span>
            </Detail>
            <Detail label="Billing period">
              {BILLING_INTERVAL_LABEL[deal.billingInterval]}
            </Detail>
            <Detail label="Expected close date">
              {deal.expectedCloseDate ? (
                formatDay(deal.expectedCloseDate)
              ) : (
                <NotSet />
              )}
            </Detail>
            <Detail label="Added by">
              {deal.createdBy.name}
              <span className="block text-xs text-muted-foreground">
                {format(new Date(deal.createdAt), "d MMM yyyy")}
              </span>
            </Detail>
            <Detail label="Tags">
              {deal.tags.length > 0 ? (
                <span className="flex flex-wrap gap-1">
                  {deal.tags.map((tag) => (
                    <TagBadge key={tag.id} tag={tag} />
                  ))}
                </span>
              ) : (
                <NotSet />
              )}
            </Detail>
          </dl>
        </ContentSurface>
        <DealEngagementCard dealId={deal.id} />
        {canViewLeads ? <DealLead dealId={deal.id} /> : null}
        <ContentSurface
          aria-labelledby="deal-stage-history"
          className="min-w-0"
        >
          <h3 id="deal-stage-history" className="mb-2 text-sm font-medium">
            Stage history
          </h3>
          <DealStageHistory id={deal.id} />
        </ContentSurface>
      </div>
      <div className="grid min-w-0 gap-4">
        {canViewFollowUps ? (
          <RecordFollowUps
            key={`follow-ups-${deal.id}`}
            entity="DEALS"
            recordId={deal.id}
            recordName={deal.title}
            ownerId={deal.owner.id}
            canEdit={deal.actions.edit}
          />
        ) : null}
        {canReadNotes ? (
          <RecordNotes
            key={`notes-${deal.id}`}
            entity="DEALS"
            recordId={deal.id}
            recordName={deal.title}
            canAdd={canAddNotes && deal.actions.edit}
          />
        ) : null}
        <RecordFiles />
      </div>
    </RecordFileDrop>
  );
}
