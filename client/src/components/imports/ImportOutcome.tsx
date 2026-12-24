"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ImportFigures } from "@/components/imports/ImportFigures";
import { ImportProblemsTable } from "@/components/imports/ImportProblemsTable";
import { ImportStatusBadge } from "@/components/imports/ImportStatusBadge";
import {
  IMPORT_FAILURE_TEXT,
  isActiveImport,
} from "@/lib/imports";
import type { ImportJobView } from "@/types";

function percentOf(job: ImportJobView): number {
  if (job.totalRows <= 0) return 0;
  return Math.min(100, Math.round((job.processedRows / job.totalRows) * 100));
}

/**
 * Step 3 of the import, left side: progress while it runs, then Added, Skipped and Failed, with the
 * words for a stop or a failure. Used by the dialog and by the sheet on Settings → Imports.
 */
export function ImportOutcomeSummary({
  job,
  timedOut,
  onFollowAgain,
}: {
  job: ImportJobView;
  /** Following the job paused after a long wait. */
  timedOut?: boolean;
  onFollowAgain?: () => void;
}) {
  const active = isActiveImport(job.status);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <ImportStatusBadge status={job.status} />
        {job.status === "QUEUED" ? (
          <span className="text-sm text-muted-foreground">
            Waiting to start. This usually takes a few seconds.
          </span>
        ) : null}
      </div>

      {active ? (
        <div className="flex flex-col gap-2" role="status" aria-live="polite">
          <Progress
            value={percentOf(job)}
            aria-label="Import progress"
          />
          <p className="text-sm tabular-nums">
            {job.processedRows.toLocaleString("en")} of{" "}
            {job.totalRows.toLocaleString("en")} rows
          </p>
        </div>
      ) : null}

      {timedOut && active ? (
        <Alert>
          <AlertTitle>This page stopped checking for updates</AlertTitle>
          <AlertDescription>
            The import goes on in the background.
            {onFollowAgain ? (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 ps-1 max-md:min-h-11"
                onClick={onFollowAgain}
              >
                Check again
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <ImportFigures
        label="Import result"
        items={[
          { label: "Added", value: job.insertedCount },
          { label: "Skipped", value: job.skippedCount },
          { label: "Failed", value: job.failedCount },
          { label: "Rows done", value: job.processedRows },
        ]}
      />

      {job.status === "FAILED" ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>The import stopped</AlertTitle>
          <AlertDescription>
            {job.failure ? IMPORT_FAILURE_TEXT[job.failure] : IMPORT_FAILURE_TEXT.UNEXPECTED}{" "}
            Rows already added stay.
          </AlertDescription>
        </Alert>
      ) : null}
      {job.status === "CANCELLED" ? (
        <p className="text-sm text-muted-foreground">
          The import was stopped. Rows already added stay.
        </p>
      ) : null}
      {job.status === "EXPIRED" ? (
        <p className="text-sm text-muted-foreground">
          This check expired before the import started. Upload the file again.
        </p>
      ) : null}
      {job.status === "COMPLETED" && job.failedCount > 0 ? (
        <p className="text-sm text-muted-foreground">
          Some rows could not be added. They are listed with the reason.
        </p>
      ) : null}
    </div>
  );
}

/** Step 3, right side: the rows with a problem or skipped as duplicates. */
export function ImportOutcomeProblems({ job }: { job: ImportJobView }) {
  return (
    <ImportProblemsTable
      errors={job.errors}
      truncated={job.errorsTruncated}
      caption="Rows with a problem or skipped"
    />
  );
}
