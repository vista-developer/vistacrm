"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  FileImportIcon,
  FileSearchIcon,
  FileUploadIcon,
  Loading03Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import { OwnerSelect } from "@/components/common/OwnerSelect";
import { StepPath, type PathStep } from "@/components/common/StepPath";
import { ImportFigures } from "@/components/imports/ImportFigures";
import { ImportFileDrop } from "@/components/imports/ImportFileDrop";
import {
  ImportOutcomeProblems,
  ImportOutcomeSummary,
} from "@/components/imports/ImportOutcome";
import { ImportProblemsTable } from "@/components/imports/ImportProblemsTable";
import { ImportTemplateMenu } from "@/components/imports/ImportTemplateMenu";
import { LeadSourceSelect } from "@/components/leads/LeadSourceSelect";
import { useImportJob } from "@/hooks/useImportJob";
import { usePermission } from "@/hooks/usePermission";
import { isApiError } from "@/lib/api-error";
import {
  FORMAT_LABEL,
  IMPORT_ENTITIES,
  IMPORT_MAX_ROWS,
  importFileProblem,
  isActiveImport,
} from "@/lib/imports";
import { useAppDispatch } from "@/store";
import {
  importsApi,
  useCancelImportMutation,
  useStartImportMutation,
} from "@/store/api/importsApi";
import type {
  AssigneeOption,
  ImportDuplicates,
  ImportJobView,
  ImportTarget,
} from "@/types";

const DUPLICATE_CHOICES = [
  { value: "SKIP", label: "Skip them" },
  { value: "IMPORT", label: "Add them anyway" },
] as const;

type Step = "file" | "check" | "import";

type Report = (state: { busy: boolean; runningId: string | null }) => void;

/**
 * Import leads, companies or contacts from a CSV or Excel file (feature 27, part C). Three
 * steps: choose the file and the options, read the check (nothing is added yet), then follow the
 * import. Wide with side-by-side panes that scroll on their own, like the export dialog; full
 * screen on phones. Closing while an import runs leaves it running and says where to follow it.
 */
export function ImportDialog({
  entity,
  open,
  onOpenChange,
  onLeftRunning,
}: {
  entity: ImportTarget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The dialog was closed while this import still ran; the caller keeps following it. */
  onLeftRunning?: (jobId: string) => void;
}) {
  const router = useRouter();
  const canFollow = usePermission("IMPORTS", "view");
  const live = useRef<{ busy: boolean; runningId: string | null }>({
    busy: false,
    runningId: null,
  });
  const report = useCallback<Report>((next) => {
    live.current = next;
  }, []);

  function handleOpenChange(next: boolean) {
    if (!next) {
      // A request is on its way: wait for its answer instead of leaving it half done.
      if (live.current.busy) return;
      const runningId = live.current.runningId;
      if (runningId) {
        onLeftRunning?.(runningId);
        toast.message("The import goes on.", {
          description: canFollow
            ? "Follow it under Settings → Imports."
            : "It finishes in the background.",
          action: canFollow
            ? {
                label: "Open",
                onClick: () =>
                  router.push(`/settings/imports?job=${runningId}`),
              }
            : undefined,
        });
      }
    }
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 p-0 sm:max-w-2xl md:max-w-[min(72rem,calc(100vw-4rem))] max-md:inset-0 max-md:start-0 max-md:top-0 max-md:h-svh max-md:max-h-none max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none rtl:max-md:translate-x-0">
        <ImportBody
          entity={entity}
          close={() => handleOpenChange(false)}
          report={report}
        />
      </DialogContent>
    </Dialog>
  );
}

function SectionTitle({ children }: { children: string }) {
  return <h3 className="text-sm font-medium">{children}</h3>;
}

function ImportBody({
  entity,
  close,
  report,
}: {
  entity: ImportTarget;
  close: () => void;
  report: Report;
}) {
  const info = IMPORT_ENTITIES[entity];
  const dispatch = useAppDispatch();
  const canAssign = usePermission(info.module, "assign");
  const isLeads = entity === "leads";

  const [file, setFile] = useState<File | null>(null);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState("");
  const [owner, setOwner] = useState<AssigneeOption | null>(null);
  const [duplicates, setDuplicates] = useState<ImportDuplicates>("SKIP");
  const [seed, setSeed] = useState<ImportJobView | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmStop, setConfirmStop] = useState(false);
  const working = useRef(false);

  const [startImport, { isLoading: starting }] = useStartImportMutation();
  const [cancelImport, { isLoading: stopping }] = useCancelImportMutation();
  const follow = useImportJob(seed?.id ?? null, seed);
  const job = follow.job;

  const step: Step = !seed
    ? "file"
    : job?.status === "PREVIEWED"
      ? "check"
      : "import";
  const running = job !== null && isActiveImport(job.status);

  const busy = checking || starting || stopping;
  useEffect(() => {
    report({ busy, runningId: running && job ? job.id : null });
  }, [report, busy, running, job]);

  function clearErrors() {
    setError(null);
    setFieldErrors({});
  }

  function chooseFile(next: File) {
    clearErrors();
    setFileProblem(importFileProblem(next));
    setFile(next);
  }

  function showFailure(failure: unknown, fallback: string) {
    if (isApiError(failure)) {
      const fields: Record<string, string> = {};
      for (const [name, messages] of Object.entries(failure.fieldErrors ?? {})) {
        if (messages[0]) fields[name] = messages[0];
      }
      setFieldErrors(fields);
      setError(failure.message);
    } else {
      setError(fallback);
    }
  }

  async function check() {
    if (!file || fileProblem || working.current) return;
    if (isLeads && !sourceId) {
      setFieldErrors({ defaultSourceId: "Choose a source for rows without one" });
      return;
    }
    working.current = true;
    clearErrors();
    setChecking(true);
    try {
      const view = await dispatch(
        importsApi.endpoints.checkImport.initiate(
          {
            entity,
            file,
            defaultSourceId: isLeads ? sourceId : undefined,
            ownerId: canAssign && owner ? owner.id : undefined,
            duplicates: isLeads ? duplicates : undefined,
          },
          { track: false },
        ),
      ).unwrap();
      setSeed(view);
    } catch (failure) {
      showFailure(failure, "The file could not be checked. Try again.");
    } finally {
      working.current = false;
      setChecking(false);
    }
  }

  async function start() {
    if (!job || working.current) return;
    working.current = true;
    clearErrors();
    try {
      setSeed(await startImport(job.id).unwrap());
    } catch (failure) {
      showFailure(failure, "The import could not be started. Try again.");
    } finally {
      working.current = false;
    }
  }

  async function stop() {
    if (!job || working.current) return;
    working.current = true;
    clearErrors();
    try {
      setSeed(await cancelImport({ id: job.id, entity: job.entity }).unwrap());
      setConfirmStop(false);
    } catch (failure) {
      setConfirmStop(false);
      showFailure(failure, "The import could not be stopped. Try again.");
    } finally {
      working.current = false;
    }
  }

  function chooseAnother() {
    clearErrors();
    setSeed(null);
    setFile(null);
    setFileProblem(null);
  }

  const steps: PathStep[] = (
    [
      { key: "file", label: "Choose file", icon: FileUploadIcon },
      { key: "check", label: "Check", icon: FileSearchIcon },
      { key: "import", label: "Import", icon: FileImportIcon },
    ] as const
  ).map((s, i) => {
    const at = ["file", "check", "import"].indexOf(step);
    return {
      key: s.key,
      label: s.label,
      icon: s.icon,
      state: i < at ? "passed" : i === at ? "current" : "ahead",
      disabled: true,
      onClick: () => undefined,
    };
  });

  const addCount = job
    ? job.readyRows + (job.options.duplicates === "IMPORT" ? job.duplicateRows : 0)
    : 0;

  const canCheck =
    file !== null &&
    fileProblem === null &&
    (!isLeads || sourceId !== "") &&
    !checking;

  return (
    <>
      <DialogHeader className="gap-3 px-6 pt-6 pb-4 pe-14">
        <div className="flex flex-col gap-1">
          <DialogTitle>Import {info.label.toLowerCase()}</DialogTitle>
          <DialogDescription>
            Add many {info.label.toLowerCase()} at once from a file. Nothing is
            added until you have seen the check.
          </DialogDescription>
        </div>
        <StepPath steps={steps} ariaLabel="Import steps" layout="scroll" />
      </DialogHeader>

      <div className="flex min-h-0 flex-col gap-6 overflow-y-auto px-6 pb-4 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-0 lg:overflow-hidden lg:p-0">
        {step === "file" ? (
          <>
            <div className="flex min-w-0 flex-col gap-4 lg:min-h-0 lg:overflow-y-auto lg:px-6 lg:pb-4">
              <SectionTitle>File</SectionTitle>
              <ImportFileDrop
                file={file}
                onChoose={chooseFile}
                disabled={checking}
                describedBy="import-file-error"
              />
              {fileProblem ? (
                <p
                  id="import-file-error"
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {fileProblem}
                </p>
              ) : null}
              <p className="text-sm text-muted-foreground">
                CSV or Excel (.xlsx), up to 5 MB and{" "}
                {IMPORT_MAX_ROWS.toLocaleString("en")} rows. Excel files are read
                from the first sheet.
              </p>
              <ImportTemplateMenu entity={entity} disabled={checking} />
            </div>
            <div className="flex min-w-0 flex-col gap-6 lg:min-h-0 lg:overflow-y-auto lg:border-s lg:border-border/60 lg:px-6 lg:pb-4">
              <SectionTitle>Options</SectionTitle>
              {isLeads ? (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="import-source">
                    Source for rows without one
                  </Label>
                  <LeadSourceSelect
                    id="import-source"
                    value={sourceId}
                    disabled={checking}
                    invalid={Boolean(fieldErrors.defaultSourceId)}
                    describedBy={
                      fieldErrors.defaultSourceId
                        ? "import-source-error"
                        : undefined
                    }
                    onChange={(next) => {
                      clearErrors();
                      setSourceId(next);
                    }}
                  />
                  {fieldErrors.defaultSourceId ? (
                    <p
                      id="import-source-error"
                      role="alert"
                      className="text-sm text-destructive"
                    >
                      {fieldErrors.defaultSourceId}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Used for every row that has no Source column value.
                    </p>
                  )}
                </div>
              ) : null}
              {canAssign ? (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="import-owner">
                    Assign rows without an owner to
                  </Label>
                  <OwnerSelect
                    id="import-owner"
                    modules={[info.entity]}
                    value={owner}
                    disabled={checking}
                    invalid={Boolean(fieldErrors.ownerId)}
                    describedBy={
                      fieldErrors.ownerId ? "import-owner-error" : undefined
                    }
                    onChange={(next) => {
                      clearErrors();
                      setOwner(next);
                    }}
                  />
                  {fieldErrors.ownerId ? (
                    <p
                      id="import-owner-error"
                      role="alert"
                      className="text-sm text-destructive"
                    >
                      {fieldErrors.ownerId}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Leave empty to assign them to yourself.
                    </p>
                  )}
                </div>
              ) : null}
              <div className="flex flex-col gap-2">
                <span id="import-duplicates-label" className="text-sm font-medium">
                  Duplicates
                </span>
                {isLeads ? (
                  <>
                    <ChoiceButtons
                      label="Duplicates"
                      options={DUPLICATE_CHOICES}
                      value={duplicates}
                      onChange={(next) => {
                        clearErrors();
                        setDuplicates(next);
                      }}
                      disabled={checking}
                      className="[&_button]:max-md:h-11"
                    />
                    <p className="text-xs text-muted-foreground">
                      A lead is a duplicate when its email or phone is already
                      in your leads, or appears earlier in the file.
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {entity === "accounts"
                      ? "Companies already in your list (same website, or same name and TRN) are skipped."
                      : "Contacts whose email already exists are skipped."}
                  </p>
                )}
              </div>
              <p className="text-sm text-muted-foreground">{info.note}</p>
            </div>
          </>
        ) : null}

        {step === "check" && job ? (
          <>
            <div className="flex min-w-0 flex-col gap-5 lg:min-h-0 lg:overflow-y-auto lg:px-6 lg:pb-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="text-sm font-medium wrap-anywhere">
                  {job.fileName}
                </p>
                <p className="text-xs text-muted-foreground">
                  {FORMAT_LABEL[job.format]} file
                </p>
              </div>
              <ImportFigures
                label="What the check found"
                items={[
                  { label: "Rows", value: job.totalRows },
                  { label: "Ready", value: job.readyRows },
                  { label: "Duplicates", value: job.duplicateRows },
                  { label: "Problems", value: job.errorRows },
                ]}
              />
              <p className="text-sm text-muted-foreground">
                {info.note}{" "}
                {isLeads && job.options.duplicates === "IMPORT"
                  ? "Duplicates will be added too."
                  : "Duplicates are skipped."}{" "}
                {job.errorRows > 0 ? "Rows with a problem are not added." : ""}
              </p>
              {isLeads && job.options.duplicates === "IMPORT" ? (
                <p className="text-sm text-muted-foreground">
                  Duplicates were not looked for. Every ready row will be added.
                </p>
              ) : null}
              <section className="flex flex-col gap-2">
                <SectionTitle>Columns</SectionTitle>
                <ul className="grid gap-x-6 gap-y-1.5 rounded-xl bg-muted/40 p-4 text-sm sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                  {job.columns.map((c, i) => (
                    <li key={`${c.header}-${i}`} className="min-w-0 wrap-anywhere">
                      {c.label ? (
                        <>
                          <span className="font-medium">{c.label}</span>{" "}
                          <span className="text-muted-foreground">
                            ← {c.header}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          {c.header || "(no heading)"} · Not used
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <div className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:overflow-y-auto lg:border-s lg:border-border/60 lg:px-6 lg:pb-4">
              <SectionTitle>Rows to look at</SectionTitle>
              <ImportProblemsTable
                errors={job.errors}
                truncated={job.errorsTruncated}
                caption="Rows with a problem or skipped as duplicates"
              />
            </div>
          </>
        ) : null}

        {step === "import" && job ? (
          <>
            <div className="flex min-w-0 flex-col gap-4 lg:min-h-0 lg:overflow-y-auto lg:px-6 lg:pb-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="text-sm font-medium wrap-anywhere">
                  {job.fileName}
                </p>
                <p className="text-xs text-muted-foreground">
                  {FORMAT_LABEL[job.format]} file
                </p>
              </div>
              <ImportOutcomeSummary
                job={job}
                timedOut={follow.timedOut}
                onFollowAgain={follow.restart}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:overflow-y-auto lg:border-s lg:border-border/60 lg:px-6 lg:pb-4">
              <SectionTitle>Rows to look at</SectionTitle>
              <ImportOutcomeProblems job={job} />
            </div>
          </>
        ) : null}

        {step === "import" && !job && follow.isError ? (
          <Alert variant="destructive" className="lg:col-span-2 lg:mx-6">
            <AlertDescription>
              The import could not be read.{" "}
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
        ) : null}
      </div>

      <div className="flex flex-col gap-3 border-t border-border/60 px-6 py-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <div role="status" aria-live="polite" className="min-h-5 text-sm">
          {checking ? (
            <span className="flex items-center gap-2 text-muted-foreground">
              <HugeiconsIcon
                icon={Loading03Icon}
                strokeWidth={2}
                aria-hidden
                className="size-4 motion-safe:animate-spin"
              />
              Checking the file…
            </span>
          ) : step === "check" && job && addCount === 0 ? (
            <span className="text-muted-foreground">
              There are no rows ready to add. Fix the file and check it again.
            </span>
          ) : null}
        </div>
        <DialogFooter className="max-md:flex-row max-md:justify-end">
          {step === "file" ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="max-md:h-11"
                disabled={checking}
                onClick={close}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="max-md:h-11"
                disabled={!canCheck}
                onClick={() => void check()}
              >
                {checking ? "Checking…" : "Check file"}
              </Button>
            </>
          ) : null}
          {step === "check" ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="max-md:h-11"
                disabled={starting}
                onClick={chooseAnother}
              >
                Choose another file
              </Button>
              <Button
                type="button"
                className="max-md:h-11"
                disabled={starting || addCount === 0 || !job?.actions.start}
                onClick={() => void start()}
              >
                {starting
                  ? "Starting…"
                  : `Import ${addCount.toLocaleString("en")} ${addCount === 1 ? "row" : "rows"}`}
              </Button>
            </>
          ) : null}
          {step === "import" ? (
            <>
              {running && job?.actions.cancel ? (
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
              <Button
                type="button"
                className="max-md:h-11"
                variant={running ? "outline" : "default"}
                onClick={close}
              >
                Close
              </Button>
            </>
          ) : null}
        </DialogFooter>
      </div>

      <AlertDialog
        open={confirmStop}
        onOpenChange={(next) => {
          if (!stopping) setConfirmStop(next);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop this import?</AlertDialogTitle>
            <AlertDialogDescription>
              Rows already added stay.
            </AlertDialogDescription>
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
