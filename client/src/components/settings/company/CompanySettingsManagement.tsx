"use client";

import { useId } from "react";
import { CompanyBankForm } from "@/components/settings/company/CompanyBankForm";
import { CompanyLogoField } from "@/components/settings/company/CompanyLogoField";
import { CompanySettingsForm } from "@/components/settings/company/CompanySettingsForm";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useGetCompanySettingsQuery } from "@/store/api/settingsApi";

/** Settings > Company: the logo row, then the details and VAT rate form, with the usual loading and error states. */
export function CompanySettingsManagement() {
  const uid = useId();
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useGetCompanySettingsQuery(undefined, { refetchOnMountOrArgChange: true });
  const settings = currentData ?? (isError ? undefined : data);

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      {isError && settings ? (
        <Alert variant="destructive">
          <AlertTitle>The company settings could not be refreshed</AlertTitle>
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
          aria-label="Loading company settings"
          className="flex flex-col gap-2"
        >
          <Skeleton className="h-16 w-40" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : !settings ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>The company settings could not be loaded</AlertTitle>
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
        <>
          <div className="border-b">
            <CompanyLogoField id={`${uid}-logo`} logo={settings.logo} />
          </div>
          <CompanySettingsForm
            key={settings.updatedAt ?? "default"}
            settings={settings}
            onReload={() => void refetch()}
          />
          <div className="border-t pt-6">
            <CompanyBankForm />
          </div>
        </>
      )}
    </div>
  );
}
