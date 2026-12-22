"use client";

import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EngagementStatusBadge } from "@/components/billing/EngagementStatusBadge";
import { SetUpClientButton } from "@/components/billing/SetUpClientButton";
import { Detail } from "@/components/common/DetailFields";
import { MoneyValue } from "@/components/common/MoneyValue";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { usePermission } from "@/hooks/usePermission";
import { BILLING_INTERVAL_LABEL } from "@/lib/deals";
import { ONBOARDING_BLOCKER_TEXT, shortDay } from "@/lib/engagements";
import {
  useGetDealEngagementQuery,
  useGetEngagementQuery,
} from "@/store/api/billingApi";

/**
 * "Client setup" card on the deal's Overview. No setup: "Not set up yet" and a Set up client button when
 * it can start, or the reason in words. With a setup: status, billing, start date and a link to the
 * client. Nothing for readers without `BILLING` view.
 */
export function DealEngagementCard({ dealId }: { dealId: string }) {
  const canView = usePermission("BILLING", "view");
  const { data, isLoading, isError, isFetching, refetch } =
    useGetDealEngagementQuery(dealId, { skip: !canView });

  if (!canView) return null;

  return (
    <ContentSurface
      aria-labelledby="deal-engagement-heading"
      className="grid min-w-0 gap-3"
    >
      <h3 id="deal-engagement-heading" className="text-sm font-medium">
        Client setup
      </h3>
      {isLoading ? (
        <div aria-busy="true" aria-label="Loading client setup">
          <Skeleton className="h-16 w-full" />
        </div>
      ) : isError || !data ? (
        <div className="grid justify-items-start gap-2">
          <Alert variant="destructive">
            <AlertDescription>
              The client setup could not be loaded.
            </AlertDescription>
          </Alert>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </div>
      ) : data.engagement ? (
        <div className="grid gap-3">
          <EngagementStatusBadge status={data.engagement.status} />
          {data.engagement.status === "ACTIVE" ? (
            <p className="text-sm text-muted-foreground">
              {data.engagement.activatedAt
                ? `Active client since ${shortDay(data.engagement.activatedAt.slice(0, 10))}.`
                : "Active client."}
            </p>
          ) : null}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
            <Detail label="Billing">
              {BILLING_INTERVAL_LABEL[data.engagement.billingInterval]},{" "}
              <MoneyValue
                amount={data.engagement.amount}
                currency={data.engagement.currency}
                interval={data.engagement.billingInterval}
                vatMode="INCLUDED"
              />
            </Detail>
            <Detail label="Starts">
              <time dateTime={data.engagement.startDate}>
                {shortDay(data.engagement.startDate)}
              </time>
            </Detail>
          </dl>
          <OpenClientLink
            engagementId={data.engagement.id}
            active={data.engagement.status === "ACTIVE"}
          />
        </div>
      ) : (
        <div className="grid justify-items-start gap-3">
          <p className="text-sm text-muted-foreground">
            {data.canStart || !data.blocker
              ? "Not set up yet."
              : `Not set up yet. ${ONBOARDING_BLOCKER_TEXT[data.blocker]}`}
          </p>
          {data.canStart ? <SetUpClientButton dealId={dealId} /> : null}
        </div>
      )}
    </ContentSurface>
  );
}

/** Opens the client page of the deal's company; the account id comes from the full setup. */
function OpenClientLink({
  engagementId,
  active,
}: {
  engagementId: string;
  active: boolean;
}) {
  const canViewBilling = usePermission("BILLING", "view");
  const canViewClients = usePermission("ACCOUNTS", "view");
  const { data } = useGetEngagementQuery(engagementId, {
    skip: !canViewClients,
  });
  if (!canViewClients || !data) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        nativeButton={false}
        render={<Link href={`/clients/${data.account.id}`} />}
      >
        Open client
      </Button>
      {active && canViewBilling ? (
        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<Link href={`/billing?q=${encodeURIComponent(data.account.name)}`} />}
        >
          Open billing
        </Button>
      ) : null}
    </div>
  );
}
