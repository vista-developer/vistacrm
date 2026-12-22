"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EngagementPanel } from "@/components/billing/EngagementPanel";
import { useGetClientEngagementsQuery } from "@/store/api/clientsApi";

/** "Engagement" tab of the client page: one panel per setup, newest first. Mount only while open. */
export function ClientEngagementsTab({
  accountId,
  onOpenBilling,
}: {
  accountId: string;
  onOpenBilling?: () => void;
}) {
  const { data, isLoading, isError, isFetching, refetch } =
    useGetClientEngagementsQuery(accountId);

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading client setup"
        className="grid gap-4"
      >
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="grid justify-items-start gap-3">
        <Alert variant="destructive">
          <AlertTitle>The setup could not be loaded</AlertTitle>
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
  if (data.length === 0) {
    return (
      <p className="rounded-xl bg-muted/40 p-6 text-sm text-muted-foreground">
        No client setup yet. Set up a client from a deal with an accepted
        quotation.
      </p>
    );
  }
  const newestFirst = [...data].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  return (
    <div className="grid gap-4">
      {newestFirst.map((engagement) => (
        <EngagementPanel
          key={engagement.id}
          engagement={engagement}
          onOpenBilling={onOpenBilling}
        />
      ))}
    </div>
  );
}
