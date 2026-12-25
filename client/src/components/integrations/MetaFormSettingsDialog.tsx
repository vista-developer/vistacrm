"use client";

import { useId, useMemo, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Loading03Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { OptionSelect } from "@/components/common/OptionSelect";
import { OwnerSelect } from "@/components/common/OwnerSelect";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Switch } from "@/components/ui/switch";
import { isApiError } from "@/lib/api-error";
import {
  initialTargets,
  mappingProblem,
  META_FIELD_TARGET_OPTIONS,
} from "@/lib/integrations";
import { useListLeadSourceOptionsQuery } from "@/store/api/leadSourcesApi";
import {
  useRefreshMetaFormsMutation,
  useUpdateMetaFormMutation,
} from "@/store/api/metaLeadsApi";
import type {
  AssigneeOption,
  MetaFieldTarget,
  MetaFormItem,
  UpdateMetaFormRequest,
} from "@/types";

const DEFAULT_SOURCE = "default";

type Errors = Partial<
  Record<"sourceId" | "holdingOwnerId" | "fieldMap", string>
>;

const FIELD_ERROR_KEYS = ["sourceId", "holdingOwnerId", "fieldMap"] as const;

function ownerOption(form: MetaFormItem): AssigneeOption | null {
  return form.holdingOwner
    ? {
        id: form.holdingOwner.id,
        name: form.holdingOwner.name,
        roleName: form.holdingOwner.isActive ? "" : "Inactive",
        invited: false,
      }
    : null;
}

/**
 * Settings of one Facebook form, in the wide two-pane dialog: where the leads come in on the
 * left, where each answer goes on the right, a pinned footer. Full screen on a phone. The body is
 * mounted only while the dialog is open, so every opening starts from the saved form.
 */
export function MetaFormSettingsDialog({
  form,
  pageId,
  enableOnOpen,
  open,
  onOpenChange,
  onExited,
}: {
  form: MetaFormItem | null;
  pageId: string | null;
  /** Opened by switching the form on: the switch starts on. */
  enableOnOpen: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExited: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100svh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 p-0 sm:max-w-2xl md:max-w-[min(72rem,calc(100vw-4rem))] max-md:inset-0 max-md:start-0 max-md:top-0 max-md:h-svh max-md:max-h-none max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none rtl:max-md:translate-x-0"
      >
        {form && pageId ? (
          <FormSettingsBody
            form={form}
            pageId={pageId}
            enableOnOpen={enableOnOpen}
            close={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function FormSettingsBody({
  form,
  pageId,
  enableOnOpen,
  close,
}: {
  form: MetaFormItem;
  pageId: string;
  enableOnOpen: boolean;
  close: () => void;
}) {
  const uid = useId();
  const [update, { isLoading: saving }] = useUpdateMetaFormMutation();
  const [refresh, { isLoading: refreshing }] = useRefreshMetaFormsMutation();
  const sources = useListLeadSourceOptionsQuery();

  const baseTargets = useMemo(
    () => initialTargets(form.questions, form.fieldMap),
    [form.questions, form.fieldMap],
  );
  const baseSource = form.source?.id ?? DEFAULT_SOURCE;
  const baseOwner = form.holdingOwner?.id ?? null;

  const [enabled, setEnabled] = useState(form.enabled || enableOnOpen);
  const [sourceId, setSourceId] = useState(baseSource);
  const [owner, setOwner] = useState<AssigneeOption | null>(() =>
    ownerOption(form),
  );
  const [targets, setTargets] = useState(baseTargets);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [changedAtFacebook, setChangedAtFacebook] = useState(false);

  const dirty =
    enabled !== form.enabled ||
    sourceId !== baseSource ||
    (owner?.id ?? null) !== baseOwner ||
    form.questions.some((q) => targets[q.key] !== baseTargets[q.key]);

  const localProblem = mappingProblem(targets, enabled);
  const busy = saving || refreshing;

  const sourceOptions = useMemo(() => {
    const active = (sources.data?.items ?? []).filter((s) => s.isActive);
    const list = [
      { value: DEFAULT_SOURCE, label: "Default Meta lead source" },
      ...active.map((s) => ({ value: s.id, label: s.name })),
    ];
    if (form.source && !active.some((s) => s.id === form.source?.id)) {
      list.push({
        value: form.source.id,
        label: `${form.source.name} (inactive)`,
      });
    }
    return list;
  }, [sources.data, form.source]);

  function setTarget(key: string, target: MetaFieldTarget) {
    setTargets((prev) => ({ ...prev, [key]: target }));
    setErrors((prev) => (prev.fieldMap ? { ...prev, fieldMap: undefined } : prev));
  }

  async function save() {
    if (busy || !dirty) return;
    const found: Errors = {};
    if (enabled && !owner) {
      found.holdingOwnerId = "Choose who holds new leads until they are assigned";
    }
    if (localProblem) found.fieldMap = localProblem;
    setErrors(found);
    setFailure(null);
    setChangedAtFacebook(false);
    if (Object.keys(found).length > 0) return;

    const body: UpdateMetaFormRequest = {
      enabled,
      sourceId: sourceId === DEFAULT_SOURCE ? null : sourceId,
      holdingOwnerId: owner?.id ?? null,
      fieldMap: form.questions.map((q) => ({
        key: q.key,
        target: targets[q.key],
      })),
    };
    try {
      await update({ id: form.id, body }).unwrap();
      toast.success(
        enabled ? "Form settings saved" : "Form settings saved, form is off",
      );
      close();
    } catch (err) {
      if (!isApiError(err)) {
        setFailure("Something went wrong. Try again.");
        return;
      }
      const placed: Errors = {};
      for (const key of FIELD_ERROR_KEYS) {
        const message = err.fieldErrors?.[key]?.[0];
        if (message) placed[key] = message;
      }
      setErrors(placed);
      setChangedAtFacebook(
        /changed on facebook/i.test(placed.fieldMap ?? err.message),
      );
      if (Object.keys(placed).length === 0) setFailure(err.message);
    }
  }

  async function refreshForms() {
    try {
      await refresh(pageId).unwrap();
      toast.success("Forms refreshed. Open the form again to see its questions.");
      close();
    } catch (err) {
      setFailure(
        isApiError(err) ? err.message : "Forms could not be refreshed. Try again.",
      );
    }
  }

  const errorText = (key: keyof Errors) =>
    errors[key] ? (
      <p
        id={`${uid}-${key}-error`}
        role="alert"
        className="text-sm text-destructive"
      >
        {errors[key]}
      </p>
    ) : null;

  return (
    <>
      <DialogHeader className="px-6 pt-6 pb-4">
        <DialogTitle>{form.name}</DialogTitle>
        <DialogDescription>
          Choose how leads from this form come in and where each answer goes.
        </DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-col gap-6 overflow-y-auto px-6 pb-4 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-0 lg:overflow-hidden lg:p-0">
        <div className="flex min-w-0 flex-col gap-6 lg:min-h-0 lg:overflow-y-auto lg:px-6 lg:pb-4">
          <div className="flex items-start justify-between gap-4">
            <div className="grid gap-1">
              <Label htmlFor={`${uid}-enabled`}>
                Receive leads from this form
              </Label>
              <p className="text-sm text-muted-foreground">
                When off, leads from this form are skipped.
              </p>
            </div>
            <Switch
              id={`${uid}-enabled`}
              checked={enabled}
              disabled={busy}
              onCheckedChange={(next) => setEnabled(next)}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-source`}>Lead source</Label>
            <OptionSelect
              id={`${uid}-source`}
              value={sourceId}
              options={sourceOptions}
              disabled={busy}
              invalid={Boolean(errors.sourceId)}
              onChange={(next) => {
                setSourceId(next);
                setErrors((prev) => ({ ...prev, sourceId: undefined }));
              }}
            />
            {errorText("sourceId")}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-owner`}>Holding person</Label>
            <OwnerSelect
              id={`${uid}-owner`}
              modules={["LEADS"]}
              value={owner}
              disabled={busy}
              invalid={Boolean(errors.holdingOwnerId)}
              describedBy={
                errors.holdingOwnerId ? `${uid}-holdingOwnerId-error` : `${uid}-owner-hint`
              }
              onChange={(next) => {
                setOwner(next);
                setErrors((prev) => ({ ...prev, holdingOwnerId: undefined }));
              }}
            />
            <p id={`${uid}-owner-hint`} className="text-sm text-muted-foreground">
              New leads wait with this person, marked Needs assigning, until a
              manager or admin assigns them. Pick someone whose leads the people
              assigning them can see, usually an Admin.
            </p>
            {errorText("holdingOwnerId")}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:min-h-0 lg:overflow-y-auto lg:border-s lg:border-border/60 lg:px-6 lg:pb-4">
          <section aria-labelledby={`${uid}-map`} className="flex flex-col gap-3">
            <h3 id={`${uid}-map`} className="text-sm font-medium">
              Where each answer goes
            </h3>
            {form.questions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                This form has no questions yet. Refresh the forms to check again.
              </p>
            ) : (
              <ul className="divide-y divide-border/60">
                {form.questions.map((q) => (
                  <li
                    key={q.key}
                    className="grid items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[minmax(0,1fr)_12rem]"
                  >
                    <div className="min-w-0">
                      <Label
                        htmlFor={`${uid}-q-${q.key}`}
                        className="block wrap-anywhere"
                      >
                        {q.label || q.key}
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        {q.type.toLowerCase().replace(/_/g, " ")}
                      </p>
                    </div>
                    <OptionSelect
                      id={`${uid}-q-${q.key}`}
                      value={targets[q.key]}
                      options={META_FIELD_TARGET_OPTIONS}
                      disabled={busy}
                      invalid={Boolean(errors.fieldMap || localProblem)}
                      onChange={(next) =>
                        setTarget(q.key, next as MetaFieldTarget)
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm text-muted-foreground">
              Answers going to What they need are written one per line: question,
              then answer.
            </p>
            {errors.fieldMap || localProblem ? (
              <p
                id={`${uid}-fieldMap-error`}
                role="alert"
                className="text-sm text-destructive"
              >
                {errors.fieldMap ?? localProblem}
              </p>
            ) : null}
          </section>
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-border/60 px-6 py-4">
        <div aria-live="polite" className="grid gap-2 empty:hidden">
          {changedAtFacebook ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center gap-3">
                This form changed on Facebook. Refresh the forms and try again.
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="max-md:h-11"
                  disabled={busy}
                  onClick={() => void refreshForms()}
                >
                  Refresh forms
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          {failure ? (
            <Alert variant="destructive">
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <DialogFooter className="max-md:flex-row max-md:justify-end">
          <Button
            type="button"
            variant="outline"
            className="max-md:h-11"
            disabled={busy}
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="max-md:h-11"
            disabled={busy || !dirty}
            onClick={() => void save()}
          >
            {saving ? (
              <>
                <HugeiconsIcon
                  icon={Loading03Icon}
                  strokeWidth={2}
                  data-icon="inline-start"
                  aria-hidden
                  className="motion-safe:animate-spin"
                />
                Saving…
              </>
            ) : (
              "Save"
            )}
          </Button>
        </DialogFooter>
      </div>
    </>
  );
}
