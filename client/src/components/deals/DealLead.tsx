"use client";

import Link from "next/link";
import { skipToken } from "@reduxjs/toolkit/query";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { Detail, NotSet } from "@/components/common/DetailFields";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { dateFormatters } from "@/lib/company-time";
import { telHref } from "@/lib/contact-links";
import { useListLeadConversionsQuery } from "@/store/api/leadConversionApi";
import { useGetLeadQuery } from "@/store/api/leadsApi";

/**
 * The lead this deal came from, with a button that opens it. Nothing for a deal that was added by
 * hand, or whose lead the reader cannot see. Render it only for readers who can view leads.
 */
export function DealLead({ dealId }: { dealId: string }) {
  const conversions = useListLeadConversionsQuery({
    entity: "DEALS",
    id: dealId,
    page: 1,
  });
  // At most one lead converts into a deal.
  const leadId = conversions.currentData?.items[0]?.id;
  const leadQuery = useGetLeadQuery(leadId ?? skipToken);
  const lead = leadQuery.currentData;
  const { day } = dateFormatters(useCompanyTimeZone());
  const failed = !lead && (conversions.isError || leadQuery.isError);

  if (!leadId && !failed) return null;
  return (
    <ContentSurface aria-labelledby="deal-lead" className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="deal-lead" className="text-sm font-medium">
          Lead
        </h3>
        {leadId ? (
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href={`/leads/${leadId}`} />}
          >
            Open lead
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              strokeWidth={2}
              data-icon="inline-end"
            />
          </Button>
        ) : null}
      </div>
      {lead ? (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
          <Detail label="Name">
            <span className="wrap-anywhere">{lead.name}</span>
          </Detail>
          <Detail label="Phone">
            {lead.phone === null ? (
              <NotSet />
            ) : lead.phoneE164 ? (
              <a
                href={telHref(lead.phoneE164)}
                className="underline-offset-4 hover:underline"
              >
                {lead.phone}
              </a>
            ) : (
              lead.phone
            )}
          </Detail>
          <Detail label="Assigned to">
            {lead.owner.name}
            {lead.owner.isActive ? null : " (inactive)"}
          </Detail>
          <Detail label="Added on">
            {day.format(new Date(lead.createdAt))}
          </Detail>
          <Detail label="Converted on">
            {lead.conversion ? (
              day.format(new Date(lead.conversion.at))
            ) : (
              <NotSet />
            )}
          </Detail>
        </dl>
      ) : failed ? (
        <div className="flex flex-wrap items-center gap-2">
          <Alert variant="destructive" className="w-auto">
            <AlertDescription>Could not load the lead.</AlertDescription>
          </Alert>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              void (leadId ? leadQuery.refetch() : conversions.refetch())
            }
          >
            Retry
          </Button>
        </div>
      ) : (
        <Skeleton className="h-24 w-full" aria-label="Loading lead" />
      )}
    </ContentSurface>
  );
}
