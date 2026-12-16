"use client";

import { format } from "date-fns";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Detail, NotSet } from "@/components/common/DetailFields";
import { TagBadge } from "@/components/common/TagBadge";
import { DealStageHistory } from "@/components/deals/DealStageHistory";
import { MoneyValue } from "@/components/common/MoneyValue";
import { BILLING_INTERVAL_LABEL, formatDay } from "@/lib/deals";
import { currencyName } from "@/lib/money";
import type { DealDetail } from "@/types";

/** Details and tags on the left, stage history on the right. One column on a phone. */
export function DealOverview({ deal }: { deal: DealDetail }) {
  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <ContentSurface aria-label="Details" className="grid min-w-0 gap-5">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <Detail label="Value">
            <MoneyValue
              amount={deal.amount}
              currency={deal.currency}
              interval={deal.billingInterval}
              empty="No value yet"
            />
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
      <ContentSurface aria-labelledby="deal-stage-history" className="min-w-0">
        <h3 id="deal-stage-history" className="mb-2 text-sm font-medium">
          Stage history
        </h3>
        <DealStageHistory id={deal.id} />
      </ContentSurface>
    </div>
  );
}
