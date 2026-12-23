"use client";

import { PeriodProformaSettingsForm } from "@/components/settings/proformas/PeriodProformaSettingsForm";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useGetPeriodProformaSettingsQuery } from "@/store/api/proformasApi";

/**
 * The "Later periods" section of Settings > Proformas: loads its own settings (so a failure here
 * never hides the numbering form) and shows the form with loading and error states.
 */
export function PeriodProformaSettingsSection() {
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useGetPeriodProformaSettingsQuery(undefined, {
      refetchOnMountOrArgChange: true,
    });
  const settings = currentData ?? (isError ? undefined : data);

  return (
    <section
      aria-labelledby="later-periods-heading"
      className="mt-8 flex max-w-4xl flex-col gap-4 pt-6"
    >
      <h2 id="later-periods-heading" className="text-base font-semibold">
        Later periods
      </h2>
      {isError && settings ? (
        <Alert variant="destructive">
          <AlertTitle>The settings could not be refreshed</AlertTitle>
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
          aria-label="Loading later-period settings"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 2 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : !settings ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>Settings could not be loaded</AlertTitle>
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
        <PeriodProformaSettingsForm
          key={settings.updatedAt ?? "default"}
          settings={settings}
          onReload={() => void refetch()}
        />
      )}
    </section>
  );
}
