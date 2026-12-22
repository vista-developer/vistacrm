"use client";

import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BillingCycleSheet } from "@/components/billing/BillingCycleSheet";
import { BillingCycleTable } from "@/components/billing/BillingCycleTable";
import { ReceivablesStrip } from "@/components/billing/ReceivablesStrip";
import { ListPagination } from "@/components/common/ListPagination";
import {
  useGetReceivablesSummaryQuery,
  useListBillingCyclesQuery,
} from "@/store/api/billingApi";

const PAGE_SIZE = 25;

/** "Billing" tab of the client page: this client's totals and periods, newest due date last. Mount only while open. */
export function ClientBillingTab({ accountId }: { accountId: string }) {
  const [page, setPage] = useState(1);
  const [openCycle, setOpenCycle] = useState<string | null>(null);
  const { data, isLoading, isError, isFetching, refetch } =
    useListBillingCyclesQuery({
      accountIds: accountId,
      page,
      limit: PAGE_SIZE,
      sort: "dueDate",
      order: "asc",
    });
  const summary = useGetReceivablesSummaryQuery({ accountIds: accountId });

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading billing periods"
        className="grid gap-2"
      >
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }
  if (isError && !data) {
    return (
      <div className="grid justify-items-start gap-3">
        <Alert variant="destructive">
          <AlertTitle>Billing periods could not be loaded</AlertTitle>
          <AlertDescription>Something went wrong. Try again.</AlertDescription>
        </Alert>
        <Button
          type="button"
          variant="outline"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          Retry
        </Button>
      </div>
    );
  }
  if (!data || data.items.length === 0) {
    return (
      <p className="rounded-xl bg-muted/40 p-6 text-sm text-muted-foreground">
        No billing periods yet. A period appears when this client is set up
        from a deal.
      </p>
    );
  }
  return (
    <div className="grid min-w-0 gap-3">
      <ReceivablesStrip
        summary={summary.data}
        isLoading={summary.isLoading}
        isError={summary.isError && !summary.data}
      />
      <BillingCycleTable cycles={data.items} hideClient onOpen={setOpenCycle} />
      <ListPagination
        page={data.page}
        limit={data.limit}
        total={data.total}
        isFetching={isFetching}
        onPageChange={setPage}
      />
      <BillingCycleSheet cycleId={openCycle} onClose={() => setOpenCycle(null)} />
    </div>
  );
}
