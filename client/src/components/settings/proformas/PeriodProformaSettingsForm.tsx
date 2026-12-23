"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { OptionSelect } from "@/components/common/OptionSelect";
import { SettingRow } from "@/components/common/SettingRow";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isApiError } from "@/lib/api-error";
import { useSavePeriodProformaSettingsMutation } from "@/store/api/proformasApi";
import type { PeriodProformaSettings } from "@/types";

const DAY_CHOICES = [0, 1, 2, 3, 5, 7, 10, 14, 21, 30];

function daysLabel(days: number): string {
  if (days === 0) return "On the due date";
  return `${days} ${days === 1 ? "day" : "days"} before`;
}

type Draft = { auto: boolean; daysBefore: string; sendTime: string };
type FieldKey = "daysBefore" | "sendTime";
type Errors = Partial<Record<FieldKey, string>>;

function toDraft(settings: PeriodProformaSettings): Draft {
  return {
    auto: settings.auto,
    daysBefore: String(settings.daysBefore),
    sendTime: settings.sendTime,
  };
}

/**
 * Settings > Proformas > Later periods: whether the app makes and emails each later period's
 * proforma by itself, how many days before the due date, and at what time. Saved on its own. Save
 * is off until something changed; a save that meets someone else's change (409) asks for a reload.
 * The parent keys it by the saved time, so a reload starts from what is stored.
 */
export function PeriodProformaSettingsForm({
  settings,
  onReload,
}: {
  settings: PeriodProformaSettings;
  onReload: () => void;
}) {
  const uid = useId();
  const [save, { isLoading }] = useSavePeriodProformaSettingsMutation();
  const [base] = useState(() => toDraft(settings));
  const [draft, setDraft] = useState<Draft>(base);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<{
    message: string;
    stale: boolean;
  } | null>(null);
  const submitting = useRef(false);

  const dirty =
    draft.auto !== base.auto ||
    draft.daysBefore !== base.daysBefore ||
    draft.sendTime !== base.sendTime;

  // A stored value outside the usual list is shown as an extra option, never hidden.
  const dayOptions = [
    ...new Set([...DAY_CHOICES, Number(base.daysBefore), Number(draft.daysBefore)]),
  ]
    .sort((a, b) => a - b)
    .map((days) => ({ value: String(days), label: daysLabel(days) }));

  function change(patch: Partial<Draft>) {
    setDraft((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch) as FieldKey[]) delete next[key];
      return next;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !dirty) return;
    setFailure(null);
    const found: Errors = {};
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.sendTime)) {
      found.sendTime = "Enter a time like 09:00";
    }
    setErrors(found);
    if (found.sendTime) {
      requestAnimationFrame(() =>
        document.getElementById(`${uid}-sendTime`)?.focus(),
      );
      return;
    }
    submitting.current = true;
    try {
      await save({
        auto: draft.auto,
        daysBefore: Number(draft.daysBefore),
        sendTime: draft.sendTime,
        updatedAt: settings.updatedAt,
      }).unwrap();
      toast.success("Later-period settings saved");
    } catch (error) {
      if (!isApiError(error)) {
        setFailure({ message: "Could not save. Try again.", stale: false });
        return;
      }
      const placed: Errors = {};
      for (const [name, messages] of Object.entries(error.fieldErrors ?? {})) {
        if ((name === "daysBefore" || name === "sendTime") && messages[0]) {
          placed[name] = messages[0];
        }
      }
      setErrors(placed);
      setFailure(
        Object.keys(placed).length > 0
          ? null
          : { message: error.message, stale: error.status === 409 },
      );
    } finally {
      submitting.current = false;
    }
  }

  const errorText = (key: FieldKey) =>
    errors[key] ? (
      <p
        id={`${uid}-${key}-error`}
        role="alert"
        className="text-sm text-destructive"
      >
        {errors[key]}
      </p>
    ) : null;
  const off = !draft.auto;

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex max-w-4xl flex-col gap-4"
    >
      <div className="divide-y">
        <SettingRow
          id={`${uid}-auto`}
          title="Make and email proformas for later periods"
          hint="The client gets the proforma, bank details and a View and pay link before each period is due. Never for a period that is already late: those are made by hand."
        >
          <div className="flex items-center gap-3">
            <Switch
              id={`${uid}-autoSwitch`}
              aria-label="Make and email proformas for later periods"
              checked={draft.auto}
              disabled={isLoading}
              onCheckedChange={(auto) => change({ auto })}
            />
            <Label htmlFor={`${uid}-autoSwitch`}>
              {draft.auto ? "On" : "Off"}
            </Label>
          </div>
        </SettingRow>

        <SettingRow
          id={`${uid}-when`}
          title="When"
          hint="How long before the due date the proforma is made and emailed, and at what time (company time)."
        >
          <div className="grid max-w-md grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <div className="grid min-w-0 content-start gap-1.5">
              <Label htmlFor={`${uid}-daysBefore`}>Days before the due date</Label>
              <OptionSelect
                id={`${uid}-daysBefore`}
                value={draft.daysBefore}
                options={dayOptions}
                disabled={isLoading || off}
                invalid={Boolean(errors.daysBefore)}
                onChange={(daysBefore) => change({ daysBefore })}
              />
              {errorText("daysBefore")}
            </div>
            <div className="grid min-w-0 content-start gap-1.5">
              <Label htmlFor={`${uid}-sendTime`}>Send at</Label>
              <Input
                id={`${uid}-sendTime`}
                type="time"
                value={draft.sendTime}
                disabled={isLoading || off}
                aria-invalid={errors.sendTime ? true : undefined}
                aria-describedby={
                  errors.sendTime ? `${uid}-sendTime-error` : undefined
                }
                onChange={(e) => change({ sendTime: e.target.value })}
              />
              {errorText("sendTime")}
            </div>
          </div>
        </SettingRow>
      </div>

      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {failure.message}
              {failure.stale ? (
                <Button type="button" size="sm" variant="secondary" onClick={onReload}>
                  Reload
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={isLoading || !dirty}
          onClick={() => {
            setDraft(base);
            setErrors({});
            setFailure(null);
          }}
        >
          Discard
        </Button>
        <Button type="submit" disabled={isLoading || !dirty}>
          {isLoading ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
