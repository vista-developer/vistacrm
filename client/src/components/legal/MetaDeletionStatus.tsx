"use client";

import { useSearchParams } from "next/navigation";
import { skipToken } from "@reduxjs/toolkit/query";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useGetMetaDeletionStatusQuery } from "@/store/api/metaLeadsApi";

const CODE = /^[A-Za-z0-9]{16}$/;
const DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "long" });

/**
 * The status of a request Meta passed on (`/data-deletion?code=...`). Shows nothing without a
 * code. An unknown or malformed code says it could not be found.
 */
export function MetaDeletionStatus() {
  const code = useSearchParams().get("code");
  const valid = code !== null && CODE.test(code);
  const { data, isLoading, isError } = useGetMetaDeletionStatusQuery(
    valid ? code : skipToken,
  );

  if (code === null) return null;

  return (
    <section
      aria-labelledby="meta-deletion-title"
      className="grid gap-3 rounded-2xl bg-muted/40 p-4 sm:p-6"
    >
      <h2
        id="meta-deletion-title"
        className="text-xl font-semibold tracking-tight"
      >
        Your Facebook deletion request
      </h2>
      {valid && isLoading ? (
        <div aria-busy="true" aria-label="Loading the request">
          <Skeleton className="h-5 w-64" />
        </div>
      ) : !valid || isError || !data ? (
        <Alert>
          <AlertTitle>We could not find this request</AlertTitle>
          <AlertDescription>
            Check the link, or use the form below to ask us directly.
          </AlertDescription>
        </Alert>
      ) : (
        <div role="status" className="grid gap-1 text-base leading-7">
          <p>
            We received your request on{" "}
            <time dateTime={data.receivedAt}>
              {DATE.format(new Date(data.receivedAt))}
            </time>
            .
          </p>
          <p>
            {data.completedAt ? (
              <>
                Your Facebook connection data was deleted on{" "}
                <time dateTime={data.completedAt}>
                  {DATE.format(new Date(data.completedAt))}
                </time>
                .
              </>
            ) : (
              "Your Facebook connection data is being deleted."
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            Leads that people filled in on our forms are our records of an
            enquiry. They are not data about the Facebook account holder, so
            they are not deleted by this request.
          </p>
        </div>
      )}
    </section>
  );
}
