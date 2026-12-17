"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isApiError } from "@/lib/api-error";
import {
  FOLLOW_UP_STEP_DAY_MAX,
  FOLLOW_UP_STEPS_MAX,
  FOLLOW_UP_TITLE_MAX_LENGTH,
} from "@/lib/constants";
import { useSaveFollowUpPlanMutation } from "@/store/api/settingsApi";
import type {
  FollowUpPlanSettings,
  FollowUpPlanStartStatus,
} from "@/types";

type StepDraft = { key: number; day: string; title: string };
type StepErrors = Partial<Record<"day" | "title", string>>;

const START_STATUSES: { value: FollowUpPlanStartStatus; label: string }[] = [
  { value: "ATC", label: "Attempted to contact" },
  { value: "CONTACTED", label: "Contacted" },
];

/** The weekdays an admin can switch off today (ISO numbers). */
const DAYS_OFF: { value: number; label: string }[] = [
  { value: 6, label: "Saturday" },
  { value: 7, label: "Sunday" },
];

type Draft = {
  enabled: boolean;
  startStatuses: FollowUpPlanStartStatus[];
  daysOff: number[];
  steps: StepDraft[];
};

function toDraft(settings: FollowUpPlanSettings): Draft {
  return {
    enabled: settings.enabled,
    startStatuses: settings.startStatuses,
    daysOff: settings.daysOff,
    steps: settings.steps.map((step, key) => ({
      key,
      day: String(step.day),
      title: step.title,
    })),
  };
}

/** The title a step gets by itself. It follows the day until the admin writes their own. */
function defaultTitle(day: number | string): string {
  return `Follow-up day ${day}`;
}

/** The draft as it would be saved: steps in day order, weekdays in order. Every step is a call. */
function normalise(draft: Draft) {
  return {
    enabled: draft.enabled,
    startStatuses: START_STATUSES.map((s) => s.value).filter((v) =>
      draft.startStatuses.includes(v),
    ),
    daysOff: [...draft.daysOff].sort((a, b) => a - b),
    steps: draft.steps
      .map((step) => ({
        day: Number(step.day),
        type: "CALL" as const,
        title: step.title.trim(),
      }))
      .sort((a, b) => a.day - b.day),
  };
}

function checkSteps(steps: StepDraft[]): Map<number, StepErrors> {
  const found = new Map<number, StepErrors>();
  const seen = new Set<number>();
  for (const step of steps) {
    const errors: StepErrors = {};
    const day = Number(step.day);
    if (!Number.isInteger(day) || day < 1 || day > FOLLOW_UP_STEP_DAY_MAX) {
      errors.day = `Enter a day from 1 to ${FOLLOW_UP_STEP_DAY_MAX}`;
    } else if (seen.has(day)) {
      errors.day = "Each day can be used once";
    } else {
      seen.add(day);
    }
    if (!step.title.trim()) errors.title = "Enter a title";
    if (errors.day || errors.title) found.set(step.key, errors);
  }
  return found;
}

/** One setting: what it is on the left, its controls on the right. Stacked on a phone. */
function SettingRow({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-labelledby={id}
      aria-describedby={`${id}-hint`}
      className="grid gap-x-12 gap-y-4 py-6 first:pt-0 md:grid-cols-[18rem_minmax(0,1fr)]"
    >
      <div className="grid content-start gap-1">
        <h3 id={id} className="text-sm font-medium">
          {title}
        </h3>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/**
 * The follow-up plan form: on or off, which statuses start it, the days off, and the steps.
 * Save is off until something changed. A change applies only to plans that start later, and a
 * save that meets someone else's change (409) asks for a reload first. The parent keys it by
 * the saved time, so a reload starts from what is stored.
 */
export function FollowUpPlanForm({
  settings,
  onReload,
}: {
  settings: FollowUpPlanSettings;
  onReload: () => void;
}) {
  const uid = useId();
  const [save, { isLoading }] = useSaveFollowUpPlanMutation();
  // What the server holds: the form's start, then the answer to each save.
  const [base, setBase] = useState(settings);
  const [draft, setDraft] = useState<Draft>(() => toDraft(settings));
  const nextKey = useRef(settings.steps.length);
  const [stepErrors, setStepErrors] = useState<Map<number, StepErrors>>(
    new Map(),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const submitting = useRef(false);

  const dirty =
    JSON.stringify(normalise(draft)) !== JSON.stringify(normalise(toDraft(base)));

  function patch(change: Partial<Draft>) {
    setDraft((prev) => ({ ...prev, ...change }));
  }

  function patchStep(key: number, change: Partial<StepDraft>) {
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps.map((s) => (s.key === key ? { ...s, ...change } : s)),
    }));
    setStepErrors((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
  }

  function changeDay(step: StepDraft, day: string) {
    const followsDay = step.title === defaultTitle(step.day);
    patchStep(step.key, {
      day,
      ...(followsDay ? { title: defaultTitle(day) } : {}),
    });
  }

  function addStep() {
    if (draft.steps.length >= FOLLOW_UP_STEPS_MAX) return;
    const last = Math.max(0, ...draft.steps.map((s) => Number(s.day) || 0));
    const day = Math.min(last + 1, FOLLOW_UP_STEP_DAY_MAX);
    const key = nextKey.current++;
    patch({
      steps: [
        ...draft.steps,
        { key, day: String(day), title: defaultTitle(day) },
      ],
    });
    requestAnimationFrame(() =>
      document.getElementById(`${uid}-step-${key}-title`)?.focus(),
    );
  }

  function toggle<T>(list: T[], value: T, on: boolean): T[] {
    return on ? [...list, value] : list.filter((v) => v !== value);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !dirty) return;
    setFormError(null);
    if (draft.steps.length === 0) {
      setFormError("Add at least one day.");
      return;
    }
    const found = checkSteps(draft.steps);
    setStepErrors(found);
    if (found.size > 0) {
      const first = draft.steps.find((s) => found.has(s.key));
      const field = first && found.get(first.key)?.day ? "day" : "title";
      if (first)
        requestAnimationFrame(() =>
          document.getElementById(`${uid}-step-${first.key}-${field}`)?.focus(),
        );
      return;
    }
    const body = normalise(draft);
    // Server errors name steps by their place in what was sent.
    const sentOrder = [...draft.steps].sort(
      (a, b) => Number(a.day) - Number(b.day),
    );
    submitting.current = true;
    try {
      const saved = await save({ ...body, updatedAt: base.updatedAt }).unwrap();
      setBase(saved);
      setDraft(toDraft(saved));
      setStale(false);
      toast.success("Follow-up plan saved");
    } catch (failure) {
      if (!isApiError(failure)) {
        setFormError("Could not save. Try again.");
        return;
      }
      const placed = new Map<number, StepErrors>();
      for (const [name, messages] of Object.entries(failure.fieldErrors ?? {})) {
        const match = /^steps\.(\d+)\.(day|title)$/.exec(name);
        const step = match ? sentOrder[Number(match[1])] : undefined;
        if (match && step) {
          placed.set(step.key, {
            ...placed.get(step.key),
            [match[2]]: messages[0],
          });
        }
      }
      setStepErrors(placed);
      setStale(failure.status === 409);
      setFormError(placed.size > 0 ? null : failure.message);
    } finally {
      submitting.current = false;
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-4xl flex-col" noValidate>
      <div className="divide-y">
        <SettingRow
          id={`${uid}-auto`}
          title="Start automatically"
          hint={
            draft.enabled
              ? "New leads get these follow-ups by themselves. Nothing is sent to the customer."
              : "Off. Leads get no plan. Plans already running go on."
          }
        >
          <Switch
            aria-labelledby={`${uid}-auto`}
            checked={draft.enabled}
            disabled={isLoading}
            onCheckedChange={(enabled) => patch({ enabled })}
          />
        </SettingRow>

        <SettingRow
          id={`${uid}-start`}
          title="When to start"
          hint="When a new lead gets one of these statuses."
        >
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            {START_STATUSES.map(({ value, label }) => (
              <div key={value} className="flex items-center gap-2">
                <Checkbox
                  id={`${uid}-status-${value}`}
                  checked={draft.startStatuses.includes(value)}
                  disabled={isLoading}
                  onCheckedChange={(on) =>
                    patch({
                      startStatuses: toggle(draft.startStatuses, value, on),
                    })
                  }
                />
                <Label htmlFor={`${uid}-status-${value}`}>{label}</Label>
              </div>
            ))}
          </div>
        </SettingRow>

        <SettingRow
          id={`${uid}-off`}
          title="Days off"
          hint="A follow-up on a day off moves to the next working day."
        >
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            {DAYS_OFF.map(({ value, label }) => (
              <div key={value} className="flex items-center gap-2">
                <Checkbox
                  id={`${uid}-off-${value}`}
                  checked={draft.daysOff.includes(value)}
                  disabled={isLoading}
                  onCheckedChange={(on) =>
                    patch({ daysOff: toggle(draft.daysOff, value, on) })
                  }
                />
                <Label htmlFor={`${uid}-off-${value}`}>{label}</Label>
              </div>
            ))}
          </div>
        </SettingRow>

        <SettingRow
          id={`${uid}-steps`}
          title="Follow-ups"
          hint="Days are counted from the day the plan starts."
        >
          <ul className="flex flex-col gap-3">
            {draft.steps.map((step) => {
              const errors = stepErrors.get(step.key) ?? {};
              const id = (field: string) => `${uid}-step-${step.key}-${field}`;
              return (
                <li key={step.key} className="grid gap-1.5">
                  <div className="flex items-center gap-3">
                    <Label
                      htmlFor={id("day")}
                      className="font-normal text-muted-foreground"
                    >
                      Day
                    </Label>
                    <Input
                      id={id("day")}
                      inputMode="numeric"
                      maxLength={2}
                      className="w-14 shrink-0 text-center"
                      value={step.day}
                      disabled={isLoading}
                      aria-invalid={errors.day ? true : undefined}
                      aria-describedby={errors.day ? id("error") : undefined}
                      onChange={(e) =>
                        changeDay(step, e.target.value.replace(/\D/g, ""))
                      }
                    />
                    <Input
                      id={id("title")}
                      aria-label={`Title for day ${step.day || "?"}`}
                      className="min-w-0 flex-1"
                      maxLength={FOLLOW_UP_TITLE_MAX_LENGTH}
                      value={step.title}
                      disabled={isLoading}
                      aria-invalid={errors.title ? true : undefined}
                      aria-describedby={errors.title ? id("error") : undefined}
                      onChange={(e) =>
                        patchStep(step.key, { title: e.target.value })
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="shrink-0 text-muted-foreground"
                      aria-label={`Remove day ${step.day || "?"}`}
                      disabled={isLoading || draft.steps.length === 1}
                      onClick={() =>
                        patch({
                          steps: draft.steps.filter((s) => s.key !== step.key),
                        })
                      }
                    >
                      <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
                    </Button>
                  </div>
                  {errors.day || errors.title ? (
                    <p
                      id={id("error")}
                      role="alert"
                      className="text-sm text-destructive"
                    >
                      {[errors.day, errors.title].filter(Boolean).join(". ")}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-4"
            disabled={isLoading || draft.steps.length >= FOLLOW_UP_STEPS_MAX}
            onClick={addStep}
          >
            <HugeiconsIcon
              icon={Add01Icon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            Add day
          </Button>
        </SettingRow>
      </div>

      <div aria-live="polite">
        {formError ? (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {formError}
              {stale ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={onReload}
                >
                  Reload
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t pt-6">
        <p className="text-sm text-muted-foreground">
          Plans already running keep their dates.
        </p>
        <Button type="submit" disabled={!dirty || isLoading}>
          {isLoading ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
