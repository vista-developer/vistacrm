"use client";

import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ImportOutcomeProblems,
  ImportOutcomeSummary,
} from "@/components/imports/ImportOutcome";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { useImportJob } from "@/hooks/useImportJob";
import { isApiError } from "@/lib/api-error";
import { FORMAT_LABEL, entityInfo } from "@/lib/imports";
import { fullDateTime } from "@/lib/relative-time";
import { useCancelImportMutation } from "@/store/api/importsApi";

/**
 * One import from Settings → Imports: the same content as the last step of the import dialog,
 * with Stop for your own running import. Mounted only while a job is chosen.
 */
export function ImportJobSheet({
  jobId,
  open,
  onOpenChange,
  onExited,
}: {
  jobId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExited: () => void;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <SheetContent className="w-full gap-0 sm:max-w-2xl">
        {jobId ? <SheetBody jobId={jobId} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({ jobId }: { jobId: string }) {
  const timeZone = useCompanyTimeZone();
  const follow = useImportJob(jobId, null);
  const job = follow.job;
  const [confirmStop, setConfirmStop] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelImport, { isLoading: stopping }] = useCancelImportMutation();

  async function stop() {
    if (!job) return;
    setError(null);
    try {
      await cancelImport({ id: job.id, entity: job.entity }).unwrap();
    } catch (failure) {
      setError(
        isApiError(failure)
          ? failure.message
          : "The import could not be stopped. Try again.",
      );
    } finally {
      setConfirmStop(false);
    }
  }

  return (
    <>
      <SheetHeader className="px-6 pt-6 pe-14">
        <SheetTitle>
          {job ? `Import of ${entityInfo(job.entity).label.toLowerCase()}` : "Import"}
        </SheetTitle>
        <SheetDescription>
          {job
            ? `${job.fileName} · ${FORMAT_LABEL[job.format]} · by ${job.createdBy.name}, ${fullDateTime(job.createdAt, timeZone)}`
            : "Loading the import"}
        </SheetDescription>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-4">
        {follow.isLoading ? (
          <div aria-busy="true" aria-label="Loading the import" className="flex flex-col gap-3">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : follow.isError || !job ? (
          <Alert variant="destructive">
            <AlertDescription>
              This import could not be loaded. It may not exist, or it is not yours to see.{" "}
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 max-md:min-h-11"
                onClick={() => void follow.refetch()}
              >
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <>
            <ImportOutcomeSummary
              job={job}
              timedOut={follow.timedOut}
              onFollowAgain={follow.restart}
            />
            <section className="flex flex-col gap-3">
              <h3 className="text-sm font-medium">Rows to look at</h3>
              <ImportOutcomeProblems job={job} />
            </section>
          </>
        )}
      </div>

      <SheetFooter className="border-t border-border/60 px-6 py-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {job?.actions.cancel &&
        (job.status === "RUNNING" || job.status === "QUEUED") ? (
          <Button
            type="button"
            variant="outline"
            className="max-md:h-11"
            disabled={stopping}
            onClick={() => setConfirmStop(true)}
          >
            Stop import
          </Button>
        ) : null}
      </SheetFooter>

      <AlertDialog
        open={confirmStop}
        onOpenChange={(next) => {
          if (!stopping) setConfirmStop(next);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop this import?</AlertDialogTitle>
            <AlertDialogDescription>Rows already added stay.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={stopping}>Keep importing</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={stopping}
              onClick={() => void stop()}
            >
              {stopping ? "Stopping…" : "Stop import"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
