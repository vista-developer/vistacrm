"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FollowUpPlanForm } from "@/components/settings/follow-ups/FollowUpPlanForm";
import { useGetFollowUpPlanQuery } from "@/store/api/settingsApi";

/** Settings > Follow-ups: loads the plan and shows the form, with the loading and error states of Currencies. */
export function FollowUpPlanManagement() {
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useGetFollowUpPlanQuery();
  const settings = currentData ?? (isError ? undefined : data);

  return (
    <div className="flex flex-col gap-4">
      {isError && settings ? (
        <Alert variant="destructive">
          <AlertTitle>The plan could not be refreshed</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            What you see may be out of date.
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading the follow-up plan"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : !settings ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>The follow-up plan could not be loaded</AlertTitle>
            <AlertDescription>Something went wrong. Try again.</AlertDescription>
          </Alert>
          <div>
            <Button
              variant="secondary"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              Retry
            </Button>
          </div>
        </div>
      ) : (
        <FollowUpPlanForm
          key={settings.updatedAt ?? "default"}
          settings={settings}
          onReload={() => void refetch()}
        />
      )}
    </div>
  );
}
