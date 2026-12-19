"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { CatalogPriceFields } from "@/components/catalog/CatalogPriceFields";
import { SeparatePrices } from "@/components/catalog/PackageTable";
import {
  PackageServiceLines,
  type PackageLineState,
} from "@/components/catalog/PackageServiceLines";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  PACKAGE_NAME_MAX_LENGTH,
  PACKAGE_SERVICES_MAX,
  PACKAGE_TAGLINE_MAX_LENGTH,
} from "@/lib/constants";
import {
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
  useCreatePackageMutation,
  useListServicesQuery,
  useUpdatePackageMutation,
} from "@/store/api/catalogApi";
import type {
  CreatePackageRequest,
  PackageLineInput,
  ServicePackageItem,
  UpdatePackageRequest,
} from "@/types";

const API_FIELDS = ["name", "tagline", "currency", "prices", "services"] as const;

type Values = {
  name: string;
  tagline: string;
  currency: string;
  rows: PriceRows;
  lines: PackageLineState[];
};

function toValues(item: ServicePackageItem | null): Values {
  return {
    name: item?.name ?? "",
    tagline: item?.tagline ?? "",
    currency: item?.currency ?? "",
    rows: item ? rowsFromPrices(item.prices) : emptyPriceRows(),
    lines: (item?.services ?? []).map((line) => ({
      serviceId: line.serviceId,
      name: line.name,
      defaultFrequency: line.defaultFrequency,
      archived: line.archived,
      included: line.included,
      note: line.note ?? "",
    })),
  };
}

function toLineInput(lines: PackageLineState[]): PackageLineInput[] {
  return lines.map((line) => ({
    serviceId: line.serviceId,
    included: line.included,
    note: line.note.trim() === "" ? null : line.note.trim(),
  }));
}

function sameLines(a: PackageLineState[], b: PackageLineState[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (line, i) =>
        line.serviceId === b[i].serviceId &&
        line.included === b[i].included &&
        line.note.trim() === b[i].note.trim(),
    )
  );
}

/**
 * Add (no `item`) or edit a package in a wide right sheet: Details, Prices and What's included.
 * Stays mounted and is driven by `open`; the form is keyed by `session`, so it starts fresh each
 * time. It cannot be dismissed while saving. `onReload` reopens the sheet on the saved version
 * after a "just changed" answer.
 */
export function PackageFormSheet({
  open,
  session,
  item,
  onClose,
  onExited,
  onReload,
}: {
  open: boolean;
  session: number;
  item: ServicePackageItem | null;
  onClose: () => void;
  onExited: () => void;
  onReload: (id: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <SheetContent
        className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-2xl motion-reduce:transition-none motion-reduce:duration-0"
        initialFocus={() => document.getElementById("package-name")}
      >
        <SheetHeader>
          <SheetTitle>{item ? "Edit package" : "Add package"}</SheetTitle>
          <SheetDescription>
            A package bundles services at one price. Staff can change the price on
            a deal.
          </SheetDescription>
        </SheetHeader>
        <PackageForm
          key={session}
          item={item}
          onClose={onClose}
          onBusyChange={setBusy}
          onReload={onReload}
        />
      </SheetContent>
    </Sheet>
  );
}

function PackageForm({
  item,
  onClose,
  onBusyChange,
  onReload,
}: {
  item: ServicePackageItem | null;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
  onReload: (id: string) => Promise<void>;
}) {
  const [createPackage] = useCreatePackageMutation();
  const [updatePackage] = useUpdatePackageMutation();
  const services = useListServicesQuery();
  const [base] = useState(() => toValues(item));
  const [values, setValues] = useState<Values>(base);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reloading, setReloading] = useState(false);
  const submitting = useRef(false);

  const onCurrencyChange = useCallback(
    (currency: string) => setValues((v) => ({ ...v, currency })),
    [],
  );
  const clearError = (key: string) =>
    setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));

  const pricesChanged = !samePriceRows(values.rows, base.rows);
  const linesChanged = !sameLines(values.lines, base.lines);
  const changed =
    values.name.trim() !== base.name ||
    values.tagline.trim() !== base.tagline ||
    values.currency !== base.currency ||
    pricesChanged ||
    linesChanged;
  const notReady = values.currency === "";

  function setBusyState(next: boolean) {
    setSaving(next);
    onBusyChange(next);
  }

  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    const name = values.name.trim();
    if (name.length < 2) found.name = "Name must be at least 2 characters";
    else if (name.length > PACKAGE_NAME_MAX_LENGTH)
      found.name = `Name must be ${PACKAGE_NAME_MAX_LENGTH} characters or fewer`;
    if (values.tagline.trim().length > PACKAGE_TAGLINE_MAX_LENGTH)
      found.tagline = `Tagline must be ${PACKAGE_TAGLINE_MAX_LENGTH} characters or fewer`;
    if (
      INTERVAL_ORDER.some((interval) => {
        const amount = values.rows[interval].amount.trim();
        return amount !== "" && !AMOUNT_PATTERN.test(amount);
      })
    )
      found.prices = "Enter an amount like 1500 or 1500.50";
    if (!values.lines.some((line) => line.included))
      found.services = "Include at least one service";
    else if (values.lines.length > PACKAGE_SERVICES_MAX)
      found.services = `A package can have up to ${PACKAGE_SERVICES_MAX} services`;
    return found;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current || !changed || notReady) return;
    const found = validate();
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;
    submitting.current = true;
    setBusyState(true);
    try {
      const name = values.name.trim();
      const tagline = values.tagline.trim();
      if (item) {
        const body: UpdatePackageRequest = { version: item.version };
        if (name !== base.name) body.name = name;
        if (tagline !== base.tagline) body.tagline = tagline === "" ? null : tagline;
        if (values.currency !== base.currency) body.currency = values.currency;
        if (pricesChanged) body.prices = rowsToInput(values.rows);
        if (linesChanged) body.services = toLineInput(values.lines);
        if (Object.keys(body).length === 1) {
          onClose();
          return;
        }
        await updatePackage({ id: item.id, body }).unwrap();
        toast.success("Package saved");
      } else {
        const body: CreatePackageRequest = {
          name,
          currency: values.currency,
          prices: rowsToInput(values.rows),
          services: toLineInput(values.lines),
        };
        if (tagline !== "") body.tagline = tagline;
        await createPackage(body).unwrap();
        toast.success("Package added");
      }
      onClose();
    } catch (err) {
      const read = readCatalogError(err, API_FIELDS);
      if (read.gone) {
        toast.error("This package no longer exists.");
        onClose();
        return;
      }
      setErrors(read.fields);
      setStale(read.stale);
      setFormError(read.stale ? "This package was just changed." : read.message);
    } finally {
      submitting.current = false;
      setBusyState(false);
    }
  }

  async function reload() {
    if (!item) return;
    setReloading(true);
    try {
      await onReload(item.id);
    } finally {
      setReloading(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      aria-busy={saving}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 overflow-y-auto px-6 pb-6">
        <div className="flex flex-col gap-8">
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

          <section aria-labelledby="package-details" className="grid gap-4">
            <h3 id="package-details" className="text-base font-semibold">
              Details
            </h3>
            <Field data-invalid={errors.name ? true : undefined}>
              <FieldLabel htmlFor="package-name">
                Name
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </FieldLabel>
              <Input
                id="package-name"
                autoComplete="off"
                placeholder="Starter"
                aria-required="true"
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? "package-name-error" : undefined}
                disabled={saving}
                value={values.name}
                onChange={(e) => {
                  setValues((v) => ({ ...v, name: e.target.value }));
                  clearError("name");
                }}
              />
              {errors.name ? (
                <FieldError id="package-name-error" role="alert">
                  {errors.name}
                </FieldError>
              ) : null}
            </Field>
            <Field data-invalid={errors.tagline ? true : undefined}>
              <FieldLabel htmlFor="package-tagline">Tagline</FieldLabel>
              <Input
                id="package-tagline"
                autoComplete="off"
                aria-invalid={errors.tagline ? true : undefined}
                aria-describedby={
                  errors.tagline ? "package-tagline-error" : "package-tagline-hint"
                }
                disabled={saving}
                value={values.tagline}
                onChange={(e) => {
                  setValues((v) => ({ ...v, tagline: e.target.value }));
                  clearError("tagline");
                }}
              />
              {errors.tagline ? (
                <FieldError id="package-tagline-error" role="alert">
                  {errors.tagline}
                </FieldError>
              ) : (
                <p id="package-tagline-hint" className="text-xs text-muted-foreground">
                  One line under the name, for example &apos;For new companies&apos;
                </p>
              )}
            </Field>
          </section>

          <section aria-labelledby="package-prices" className="grid gap-4">
            <h3 id="package-prices" className="text-base font-semibold">
              Prices
            </h3>
            <CatalogPriceFields
              idPrefix="package"
              currency={values.currency}
              rows={values.rows}
              saved={item?.prices}
              keepCurrency={item?.currency}
              errors={{ currency: errors.currency, prices: errors.prices }}
              disabled={saving}
              onCurrencyChange={(next) => {
                onCurrencyChange(next);
                clearError("currency");
              }}
              onRowChange={(interval, patch) => {
                setValues((v) => ({
                  ...v,
                  rows: { ...v.rows, [interval]: { ...v.rows[interval], ...patch } },
                }));
                clearError("prices");
              }}
            />
            {item && item.separatePrices.length > 0 ? (
              <SeparatePrices
                package={item}
                prefix="If bought separately: "
                suffix=", excl. VAT"
                className="text-sm text-muted-foreground"
              />
            ) : null}
          </section>

          <section aria-labelledby="package-included" className="grid gap-4">
            <h3 id="package-included" className="text-base font-semibold">
              What&apos;s included
            </h3>
            <PackageServiceLines
              idPrefix="package"
              lines={values.lines}
              services={services.currentData?.items}
              error={errors.services}
              disabled={saving}
              onChange={(lines) => {
                setValues((v) => ({ ...v, lines }));
                clearError("services");
              }}
            />
            {services.isError && !services.currentData ? (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-2 text-sm text-destructive"
              >
                Services could not be loaded.
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void services.refetch()}
                  disabled={services.isFetching}
                >
                  Retry
                </Button>
              </div>
            ) : null}
          </section>
        </div>
      </div>
      <SheetFooter className="flex-row justify-end border-t">
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || !changed || notReady}>
          {saving ? "Saving…" : item ? "Save" : "Add package"}
        </Button>
      </SheetFooter>
    </form>
  );
}
