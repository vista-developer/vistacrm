"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { CatalogPriceFields } from "@/components/catalog/CatalogPriceFields";
import {
  DUE_DAYS_MAX,
  DUE_MONTHS_MAX,
  DueRuleFields,
  readDueNumber,
} from "@/components/services/DueRuleFields";
import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  SERVICE_CODE_MAX_LENGTH,
  SERVICE_DESCRIPTION_MAX_LENGTH,
  SERVICE_NAME_MAX_LENGTH,
} from "@/lib/constants";
import {
  FREQUENCY_LABEL,
  INTERVAL_ORDER,
  emptyPriceRows,
  readCatalogError,
  rowsFromPrices,
  rowsToInput,
  samePriceRows,
  type PriceRows,
} from "@/lib/catalog";
import { AMOUNT_PATTERN } from "@/lib/deals";
import {
  useCreateServiceMutation,
  useUpdateServiceMutation,
} from "@/store/api/catalogApi";
import type {
  BillingInterval,
  CreateServiceRequest,
  ServiceItem,
  UpdateServiceRequest,
} from "@/types";

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{0,19}$/;
const FREQUENCIES = INTERVAL_ORDER.map((value) => ({
  value,
  label: FREQUENCY_LABEL[value],
}));
const API_FIELDS = [
  "name",
  "code",
  "description",
  "defaultFrequency",
  "currency",
  "prices",
  "dueMonthsAfter",
  "dueDaysAfter",
] as const;

type Values = {
  name: string;
  frequency: BillingInterval;
  currency: string;
  rows: PriceRows;
  code: string;
  description: string;
  /** Typed text of the due rule: whole numbers. */
  dueMonths: string;
  dueDays: string;
};

/** The due rule as one comparable text, so "0" and "" count as the same. */
function dueNumbers(v: Pick<Values, "dueMonths" | "dueDays">): string {
  return `${readDueNumber(v.dueMonths, DUE_MONTHS_MAX)}/${readDueNumber(v.dueDays, DUE_DAYS_MAX)}`;
}

function toValues(service: ServiceItem | null): Values {
  return {
    name: service?.name ?? "",
    frequency: service?.defaultFrequency ?? "MONTHLY",
    currency: service?.currency ?? "",
    rows: service ? rowsFromPrices(service.prices) : emptyPriceRows(),
    code: service?.code ?? "",
    description: service?.description ?? "",
    dueMonths: String(service?.dueMonthsAfter ?? 0),
    dueDays: String(service?.dueDaysAfter ?? 0),
  };
}

/**
 * Add (no `service`) or edit a service. Stays mounted and is driven by `open`; the form inside is
 * keyed by `session`, so it starts fresh each time. It cannot be dismissed while saving.
 * `onReload` opens the dialog again on the saved version after a "just changed" answer.
 */
export function ServiceFormDialog({
  open,
  session,
  service,
  onClose,
  onExited,
  onReload,
}: {
  open: boolean;
  session: number;
  service: ServiceItem | null;
  onClose: () => void;
  onExited: () => void;
  onReload: (id: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <ScrollDialogContent showCloseButton={!busy} className="sm:max-w-lg">
        <ServiceForm
          key={session}
          service={service}
          onClose={onClose}
          onBusyChange={setBusy}
          onReload={onReload}
        />
      </ScrollDialogContent>
    </Dialog>
  );
}

function ServiceForm({
  service,
  onClose,
  onBusyChange,
  onReload,
}: {
  service: ServiceItem | null;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
  onReload: (id: string) => Promise<void>;
}) {
  const [createService] = useCreateServiceMutation();
  const [updateService] = useUpdateServiceMutation();
  const [base] = useState(() => toValues(service));
  const [values, setValues] = useState<Values>(base);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [moreOpen, setMoreOpen] = useState(
    Boolean(base.code) || Boolean(base.description),
  );
  const submitting = useRef(false);

  const patch = (next: Partial<Values>, clear: readonly string[] = []) => {
    setValues((v) => ({ ...v, ...next }));
    if (clear.length > 0)
      setErrors((e) => {
        const copy = { ...e };
        for (const key of clear) delete copy[key];
        return copy;
      });
  };
  const onCurrencyChange = useCallback(
    (currency: string) => setValues((v) => ({ ...v, currency })),
    [],
  );

  const pricesChanged = !samePriceRows(values.rows, base.rows);
  const changed =
    values.name.trim() !== base.name ||
    values.frequency !== base.frequency ||
    values.currency !== base.currency ||
    pricesChanged ||
    values.code.trim() !== base.code ||
    values.description.trim() !== base.description.trim() ||
    dueNumbers(values) !== dueNumbers(base);
  const notReady = values.currency === "";

  function setBusyState(next: boolean) {
    setSaving(next);
    onBusyChange(next);
  }

  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    const name = values.name.trim();
    if (name.length < 2) found.name = "Name must be at least 2 characters";
    else if (name.length > SERVICE_NAME_MAX_LENGTH)
      found.name = `Name must be ${SERVICE_NAME_MAX_LENGTH} characters or fewer`;
    const code = values.code.trim().toUpperCase();
    if (code !== "" && !CODE_PATTERN.test(code))
      found.code = "Use up to 20 letters, digits or dashes";
    if (values.description.trim().length > SERVICE_DESCRIPTION_MAX_LENGTH)
      found.description = `Description must be ${SERVICE_DESCRIPTION_MAX_LENGTH} characters or fewer`;
    if (
      INTERVAL_ORDER.some((interval) => {
        const amount = values.rows[interval].amount.trim();
        return amount !== "" && !AMOUNT_PATTERN.test(amount);
      })
    )
      found.prices = "Enter an amount like 1500 or 1500.50";
    if (readDueNumber(values.dueMonths, DUE_MONTHS_MAX) === null)
      found.dueMonthsAfter = `Enter 0 to ${DUE_MONTHS_MAX}`;
    if (readDueNumber(values.dueDays, DUE_DAYS_MAX) === null)
      found.dueDaysAfter = `Enter 0 to ${DUE_DAYS_MAX}`;
    return found;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current || !changed || notReady) return;
    const found = validate();
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      if (found.code || found.description) setMoreOpen(true);
      return;
    }
    submitting.current = true;
    setBusyState(true);
    try {
      const name = values.name.trim();
      const code = values.code.trim().toUpperCase();
      const description = values.description.trim();
      const dueMonthsNow = readDueNumber(values.dueMonths, DUE_MONTHS_MAX) ?? 0;
      const dueDaysNow = readDueNumber(values.dueDays, DUE_DAYS_MAX) ?? 0;
      if (service) {
        const body: UpdateServiceRequest = { version: service.version };
        if (name !== base.name) body.name = name;
        if (values.frequency !== base.frequency)
          body.defaultFrequency = values.frequency;
        if (values.currency !== base.currency) body.currency = values.currency;
        if (pricesChanged) body.prices = rowsToInput(values.rows);
        if (code !== base.code) body.code = code === "" ? null : code;
        if (description !== base.description.trim())
          body.description = description === "" ? null : description;
        if (dueNumbers(values) !== dueNumbers(base)) {
          body.dueMonthsAfter = dueMonthsNow;
          body.dueDaysAfter = dueDaysNow;
        }
        if (Object.keys(body).length === 1) {
          onClose();
          return;
        }
        await updateService({ id: service.id, body }).unwrap();
        toast.success("Service saved");
      } else {
        const body: CreateServiceRequest = {
          name,
          defaultFrequency: values.frequency,
          currency: values.currency,
          prices: rowsToInput(values.rows),
        };
        if (code !== "") body.code = code;
        if (description !== "") body.description = description;
        if (dueMonthsNow !== 0 || dueDaysNow !== 0) {
          body.dueMonthsAfter = dueMonthsNow;
          body.dueDaysAfter = dueDaysNow;
        }
        await createService(body).unwrap();
        toast.success("Service added");
      }
      onClose();
    } catch (err) {
      const read = readCatalogError(err, API_FIELDS);
      if (read.gone) {
        toast.error("This service no longer exists.");
        onClose();
        return;
      }
      setErrors(read.fields);
      if (read.fields.code || read.fields.description) setMoreOpen(true);
      setStale(read.stale);
      setFormError(read.stale ? "This service was just changed." : read.message);
    } finally {
      submitting.current = false;
      setBusyState(false);
    }
  }

  async function reload() {
    if (!service) return;
    setReloading(true);
    try {
      await onReload(service.id);
    } finally {
      setReloading(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{service ? "Edit service" : "Add service"}</DialogTitle>
        <DialogDescription>
          Deals and quotations pick from your services.
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={(event) => void submit(event)} noValidate aria-busy={saving}>
        <FieldGroup>
          <div aria-live="polite">
            {formError ? (
              <Alert variant="destructive">
                <AlertDescription className="flex flex-wrap items-center gap-3">
                  {formError}
                  {stale ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void reload()}
                      disabled={reloading}
                    >
                      {reloading ? "Reloading…" : "Reload"}
                    </Button>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : null}
          </div>

          <Field data-invalid={errors.name ? true : undefined}>
            <FieldLabel htmlFor="service-name">
              Name
              <span aria-hidden="true" className="text-destructive">
                *
              </span>
            </FieldLabel>
            <Input
              id="service-name"
              autoComplete="off"
              placeholder="VAT return filing"
              aria-required="true"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "service-name-error" : undefined}
              disabled={saving}
              value={values.name}
              onChange={(e) => patch({ name: e.target.value }, ["name"])}
            />
            {errors.name ? (
              <FieldError id="service-name-error" role="alert">
                {errors.name}
              </FieldError>
            ) : null}
          </Field>

          <Field data-invalid={errors.defaultFrequency ? true : undefined}>
            <FieldLabel id="service-frequency-label">
              How often is the work done?
            </FieldLabel>
            <ChoiceButtons
              label="How often is the work done?"
              options={FREQUENCIES}
              value={values.frequency}
              disabled={saving}
              onChange={(frequency) => patch({ frequency })}
            />
            <p className="text-xs text-muted-foreground">
              Used when you add this service to a client. Billing can follow a
              different period.
            </p>
            {errors.defaultFrequency ? (
              <FieldError role="alert">{errors.defaultFrequency}</FieldError>
            ) : null}
          </Field>

          <div className="grid gap-3">
            <h3 className="text-sm font-medium">Prices</h3>
            <CatalogPriceFields
              idPrefix="service"
              currency={values.currency}
              rows={values.rows}
              saved={service?.prices}
              keepCurrency={service?.currency}
              errors={{ currency: errors.currency, prices: errors.prices }}
              disabled={saving}
              onCurrencyChange={(next) => {
                onCurrencyChange(next);
                setErrors((e) => ({ ...e, currency: "" }));
              }}
              onRowChange={(interval, rowPatch) => {
                setValues((v) => ({
                  ...v,
                  rows: { ...v.rows, [interval]: { ...v.rows[interval], ...rowPatch } },
                }));
                setErrors((e) => ({ ...e, prices: "" }));
              }}
            />
          </div>

          <DueRuleFields
            idPrefix="service-due"
            months={values.dueMonths}
            days={values.dueDays}
            frequency={values.frequency}
            monthsError={errors.dueMonthsAfter}
            daysError={errors.dueDaysAfter}
            disabled={saving}
            onMonthsChange={(next) => patch({ dueMonths: next }, ["dueMonthsAfter"])}
            onDaysChange={(next) => patch({ dueDays: next }, ["dueDaysAfter"])}
          />

          <Collapsible open={moreOpen} onOpenChange={setMoreOpen}>
            <CollapsibleTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="group/more -ms-2.5"
                />
              }
            >
              More details
              <HugeiconsIcon
                icon={ArrowDown01Icon}
                strokeWidth={2}
                data-icon="inline-end"
                aria-hidden
                className="motion-safe:transition-transform group-aria-expanded/more:rotate-180"
              />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="grid gap-4 pt-3">
                <Field data-invalid={errors.code ? true : undefined}>
                  <FieldLabel htmlFor="service-code">Code</FieldLabel>
                  <Input
                    id="service-code"
                    autoComplete="off"
                    maxLength={SERVICE_CODE_MAX_LENGTH}
                    aria-invalid={errors.code ? true : undefined}
                    aria-describedby={
                      errors.code ? "service-code-error" : "service-code-hint"
                    }
                    disabled={saving}
                    value={values.code.toUpperCase()}
                    onChange={(e) =>
                      patch({ code: e.target.value.toUpperCase() }, ["code"])
                    }
                    className="uppercase sm:max-w-48"
                  />
                  {errors.code ? (
                    <FieldError id="service-code-error" role="alert">
                      {errors.code}
                    </FieldError>
                  ) : (
                    <p id="service-code-hint" className="text-xs text-muted-foreground">
                      Optional. Short code, for example VAT-Q
                    </p>
                  )}
                </Field>
                <Field data-invalid={errors.description ? true : undefined}>
                  <FieldLabel htmlFor="service-description">Description</FieldLabel>
                  <Textarea
                    id="service-description"
                    rows={3}
                    maxLength={SERVICE_DESCRIPTION_MAX_LENGTH}
                    aria-invalid={errors.description ? true : undefined}
                    aria-describedby={
                      errors.description
                        ? "service-description-error"
                        : "service-description-hint"
                    }
                    disabled={saving}
                    value={values.description}
                    onChange={(e) =>
                      patch({ description: e.target.value }, ["description"])
                    }
                  />
                  {errors.description ? (
                    <FieldError id="service-description-error" role="alert">
                      {errors.description}
                    </FieldError>
                  ) : (
                    <p
                      id="service-description-hint"
                      className="text-xs text-muted-foreground"
                    >
                      Shown on quotations
                    </p>
                  )}
                </Field>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </FieldGroup>
        <DialogFooter className="mt-6">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || !changed || notReady}>
            {saving ? "Saving…" : service ? "Save" : "Add service"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
