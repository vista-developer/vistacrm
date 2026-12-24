"use client";

import type { ReactNode } from "react";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { DashboardStatCard } from "@/components/dashboard/DashboardStatCard";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { ReportSkeleton } from "@/components/reports/ReportSkeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { isApiError } from "@/lib/api-error";
import type { StatCardSpec } from "@/lib/dashboard";
import { cn } from "@/lib/utils";

/** A report panel: a surface with its title. Never nested; two sit side by side from `xl`. */
export function ReportPanel({
  id,
  title,
  note,
  actions,
  className,
  children,
}: {
  id: string;
  title: string;
  /** One short line under the title, in words. */
  note?: string;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ContentSurface
      aria-labelledby={id}
      className={cn("flex min-w-0 flex-col gap-3 sm:p-5", className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={id} className="text-base font-semibold">
            {title}
          </h2>
          {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </ContentSurface>
  );
}

/** A part the reader may not see: one line in its place, never a zero. */
export function ReportHidden({ children }: { children: string }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

/** The four stat cards, equal size. A card whose part is null is left out; the rest are not stretched. */
export function ReportStatRow({ cards }: { cards: StatCardSpec[] }) {
  if (cards.length === 0) return null;
  return (
    <section
      aria-label="Key figures"
      className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {cards.map((spec) => (
        <DashboardStatCard key={spec.key} spec={spec} />
      ))}
    </section>
  );
}

/** Said under the toolbar when a figure cannot open an exact list. */
export function ReportInexactNote({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p role="note" className="text-sm text-muted-foreground">
      These figures follow your report reach, which is narrower than the lists, so they do not
      open a list.
    </p>
  );
}

/** The message the server gave for a bad date (400), or null for any other error. */
export function periodMessageFrom(error: unknown): string | null {
  if (!isApiError(error) || error.status !== 400) return null;
  return error.fieldErrors?.to?.[0] ?? error.fieldErrors?.from?.[0] ?? error.message;
}

type QueryLike<T> = {
  data?: T;
  error?: unknown;
  isLoading: boolean;
  isUninitialized?: boolean;
  isFetching: boolean;
  refetch: () => unknown;
};

/**
 * Loading, error and content for one report. A refetch keeps the content (dimmed, `aria-busy`).
 * 403 is "no access", 422 says to choose a shorter period, a 400 on dates is left to the picker
 * (nothing is drawn here), anything else offers Try again.
 */
export function ReportStatus<T>({
  query,
  loadingLabel,
  children,
}: {
  query: QueryLike<T>;
  loadingLabel: string;
  children: (data: T) => ReactNode;
}) {
  const { data, error, isLoading, isUninitialized, isFetching, refetch } = query;
  if (isLoading || isUninitialized) return <ReportSkeleton label={loadingLabel} />;
  const status = isApiError(error) ? error.status : undefined;
  if (status === 403) return <AccessDenied />;
  if (status === 422) {
    return (
      <Alert variant="destructive">
        <AlertTitle>There is too much to show.</AlertTitle>
        <AlertDescription>Choose a shorter period.</AlertDescription>
      </Alert>
    );
  }
  if (!data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>The report could not be loaded.</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center gap-3">
          Something went wrong.
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="max-md:h-11"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <div
      aria-busy={isFetching}
      className={cn(
        "flex flex-col gap-4 transition-opacity motion-reduce:transition-none md:gap-6",
        isFetching && "opacity-60",
      )}
    >
      {children(data)}
    </div>
  );
}
