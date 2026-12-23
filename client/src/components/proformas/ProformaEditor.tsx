"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { arrayMove } from "@dnd-kit/sortable";
import { toast } from "sonner";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { DatePicker } from "@/components/common/DatePicker";
import { Detail } from "@/components/common/DetailFields";
import { AddServiceCombobox } from "@/components/quotations/AddServiceCombobox";
import { LineItemsTable } from "@/components/quotations/LineItemsTable";
import { PackagePickerDialog } from "@/components/quotations/PackagePickerDialog";
import { QuotationLinesReadOnly } from "@/components/quotations/QuotationLinesReadOnly";
import { QuotationTotals } from "@/components/quotations/QuotationTotals";
import { UnsavedChangesDialog } from "@/components/roles/UnsavedChangesDialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useQuotationTotals } from "@/hooks/useQuotationTotals";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { isApiError } from "@/lib/api-error";
import { FREQUENCY_LABEL } from "@/lib/catalog";
import {
  PROFORMA_NOTE_MAX_LENGTH,
  QUOTATION_ATTENTION_MAX_LENGTH,
  QUOTATION_ITEMS_MAX,
} from "@/lib/constants";
import { formatDay } from "@/lib/deals";
import { proformaFor } from "@/lib/proformas";
import {
  catalogLine,
  checkLine,
  customLine,
  hasErrors,
  lineFromServer,
  linesSignature,
  sameVatMode,
  toLineInput,
  type LineDraft,
  type LineErrors,
} from "@/lib/quotation-draft";
import { useUpdateProformaMutation } from "@/store/api/proformasApi";
import type {
  CatalogOption,
  ProformaDetail,
  UpdateProformaRequest,
} from "@/types";

type Fields = {
  dueOn: string;
  periodStart: string;
  attentionName: string;
  note: string;
};
type FieldKey = keyof Fields;
type FieldErrors = Partial<Record<FieldKey, string>>;

const SERVER_FIELDS: readonly string[] = [
  "dueOn",
  "periodStart",
  "attentionName",
  "note",
];

function fieldsFromServer(proforma: ProformaDetail): Fields {
  return {
    dueOn: proforma.dueOn,
    periodStart: proforma.periodStart ?? "",
    attentionName: proforma.attentionName ?? "",
    note: proforma.note ?? "",
  };
}

/**
 * The draft editor: due date, the period (a later one only), attention, lines, totals and a note.
 * The figures typed are text; net, VAT and totals come from the server. Lines that are the accepted
 * quotation's are shown read-only. Save sends only what changed (`items` whole when any line
 * changed) with the `updatedAt` last read as `If-Match`. The parent keys it by `updatedAt`, so a
 * reload or a save starts from what is stored.
 */
export function ProformaEditor({
  proforma,
  onReload,
  onDirtyChange,
}: {
  proforma: ProformaDetail;
  onReload: () => void;
  /** Tells the page when there are unsaved edits (it disables Send until they are saved). */
  onDirtyChange: (dirty: boolean) => void;
}) {
  const uid = useId();
  const today = useCompanyToday();
  const [update] = useUpdateProformaMutation();
  const packageDialog = useExitableDialog<true>();

  const [saved] = useState(() => ({
    fields: fieldsFromServer(proforma),
    lines: proforma.items.map(lineFromServer),
  }));
  const [fields, setFields] = useState<Fields>(saved.fields);
  const [lines, setLines] = useState<LineDraft[]>(saved.lines);
  const [lineErrors, setLineErrors] = useState<Record<string, LineErrors>>({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [pending, setPending] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const submitting = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const locked = proforma.linesLocked;
  const later = proforma.purpose === "LATER_PERIOD";
  function changesFor(f: Fields, l: LineDraft[]): UpdateProformaRequest {
    const next: UpdateProformaRequest = {};
    if (f.dueOn !== saved.fields.dueOn) next.dueOn = f.dueOn;
    if (later && f.periodStart !== saved.fields.periodStart)
      next.periodStart = f.periodStart;
    if (f.attentionName.trim() !== saved.fields.attentionName.trim())
      next.attentionName = f.attentionName.trim() || null;
    if (f.note.trim() !== saved.fields.note.trim())
      next.note = f.note.trim() || null;
    if (!locked && linesSignature(l) !== linesSignature(saved.lines))
      next.items = l.map(toLineInput);
    return next;
  }
  const isDirty = (f: Fields, l: LineDraft[]) =>
    Object.keys(changesFor(f, l)).length > 0;
  const changes = changesFor(fields, lines);
  const linesChanged = changes.items !== undefined;
  const dirty = Object.keys(changes).length > 0;
  const guard = useUnsavedChangesGuard(dirty);

  const totals = useQuotationTotals({
    document: "PROFORMA",
    currency: proforma.currency,
    lines,
    saved: {
      totals: proforma.totals,
      keys: proforma.items.map((item) => item.id),
    },
    unchanged: !linesChanged,
  });

  const full = lines.length >= QUOTATION_ITEMS_MAX;
  const disabled = pending;

  // Every edit goes through these two, so the page hears about unsaved changes from the event itself.
  function updateFields(fn: (prev: Fields) => Fields) {
    const next = fn(fields);
    setFields(next);
    onDirtyChange(isDirty(next, lines));
  }
  function updateLines(fn: (prev: LineDraft[]) => LineDraft[]) {
    const next = fn(lines);
    setLines(next);
    onDirtyChange(isDirty(fields, next));
  }

  function setField<K extends FieldKey>(key: K, value: Fields[K]) {
    updateFields((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function addLine(line: LineDraft) {
    if (lines.length >= QUOTATION_ITEMS_MAX) return;
    updateLines((prev) => [...prev, line]);
    setItemsError(null);
    setAnnouncement(`Added ${line.name.trim() || "a custom line"}`);
  }

  function addCatalog(option: CatalogOption) {
    addLine(catalogLine(option, proforma.billingInterval, proforma.currency));
  }

  function changeLine(key: string, patch: Partial<LineDraft>) {
    updateLines((prev) =>
      prev.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
    setLineErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setItemsError(null);
  }

  function removeLine(key: string) {
    if (lines.length <= 1) return;
    updateLines((prev) => prev.filter((line) => line.key !== key));
    setLineErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setAnnouncement("Line removed");
  }

  function moveLine(key: string, direction: -1 | 1) {
    updateLines((prev) => {
      const from = prev.findIndex((line) => line.key === key);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      return arrayMove(prev, from, to);
    });
  }

  function reorderLine(key: string, toIndex: number) {
    updateLines((prev) => {
      const from = prev.findIndex((line) => line.key === key);
      return from < 0 ? prev : arrayMove(prev, from, toIndex);
    });
  }

  function discard() {
    setFields(saved.fields);
    setLines(saved.lines);
    onDirtyChange(false);
    setLineErrors({});
    setFieldErrors({});
    setItemsError(null);
    setFormError(null);
    setStale(false);
  }

  function focusFirstError() {
    requestAnimationFrame(() =>
      formRef.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus(),
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !dirty) return;
    setFormError(null);
    setStale(false);

    const found: FieldErrors = {};
    if (!fields.dueOn) found.dueOn = "Choose a date";
    else if (fields.dueOn !== saved.fields.dueOn && fields.dueOn < today)
      found.dueOn = "Choose today or a later date";
    if (later && !fields.periodStart) found.periodStart = "Choose a date";
    if (fields.attentionName.trim().length > QUOTATION_ATTENTION_MAX_LENGTH) {
      found.attentionName = `Use ${QUOTATION_ATTENTION_MAX_LENGTH} characters or fewer`;
    }
    if (fields.note.trim().length > PROFORMA_NOTE_MAX_LENGTH) {
      found.note = `Use ${PROFORMA_NOTE_MAX_LENGTH} characters or fewer`;
    }
    const byLine: Record<string, LineErrors> = {};
    if (linesChanged) {
      for (const line of lines) {
        const errors = checkLine(line);
        if (hasErrors(errors)) byLine[line.key] = errors;
      }
    }
    setFieldErrors(found);
    setLineErrors(byLine);
    if (Object.keys(found).length > 0 || Object.keys(byLine).length > 0) {
      focusFirstError();
      return;
    }

    submitting.current = true;
    setPending(true);
    try {
      await update({
        id: proforma.id,
        dealId: proforma.deal.id,
        updatedAt: proforma.updatedAt,
        body: changes,
      }).unwrap();
      toast.success("Draft saved");
    } catch (failure) {
      if (!isApiError(failure)) {
        setFormError("Could not save. Try again.");
        return;
      }
      if (failure.status === 412) {
        setStale(true);
        setFormError("This proforma was just changed. Reload and try again.");
        return;
      }
      if (failure.status === 404) {
        setFormError("This proforma no longer exists.");
        setStale(true);
        return;
      }
      if (failure.status === 409) setStale(true);
      const placed: FieldErrors = {};
      let items: string | null = null;
      for (const [name, messages] of Object.entries(failure.fieldErrors ?? {})) {
        const message = messages[0];
        if (!message) continue;
        if (SERVER_FIELDS.includes(name)) placed[name as FieldKey] = message;
        else if (name === "items" || name.startsWith("items")) items = message;
      }
      setFieldErrors(placed);
      setItemsError(items);
      setFormError(
        Object.keys(placed).length > 0 || items ? null : failure.message,
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const fieldError = (key: FieldKey) =>
    fieldErrors[key] ? (
      <p
        id={`${uid}-${key}-error`}
        role="alert"
        className="text-sm text-destructive"
      >
        {fieldErrors[key]}
      </p>
    ) : null;
  const invalid = (key: FieldKey) =>
    fieldErrors[key]
      ? { "aria-invalid": true as const, "aria-describedby": `${uid}-${key}-error` }
      : {};

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="grid min-w-0 gap-8">
      <p role="status" className="sr-only">
        {announcement}
      </p>

      <section aria-labelledby={`${uid}-details`} className="grid gap-4">
        <h3 id={`${uid}-details`} className="text-sm font-medium">
          Details
        </h3>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Detail label="For">{proformaFor(proforma)}</Detail>
          <Detail label="Currency">{proforma.currency}</Detail>
          <Detail label="Billing period">
            {FREQUENCY_LABEL[proforma.billingInterval]}
          </Detail>
          {later && proforma.periodEnd ? (
            <Detail label="Period ends">
              {fields.periodStart === saved.fields.periodStart ? (
                <time dateTime={proforma.periodEnd}>
                  {formatDay(proforma.periodEnd)}
                </time>
              ) : (
                <span className="text-muted-foreground">Set when you save</span>
              )}
            </Detail>
          ) : null}
        </dl>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="grid min-w-0 content-start gap-1.5">
            <Label htmlFor={`${uid}-dueOn`}>Due date</Label>
            <DatePicker
              id={`${uid}-dueOn`}
              label="Due date"
              value={fields.dueOn}
              min={today}
              required
              disabled={disabled}
              invalid={Boolean(fieldErrors.dueOn)}
              describedBy={fieldErrors.dueOn ? `${uid}-dueOn-error` : undefined}
              onChange={(day) => setField("dueOn", day)}
            />
            {fieldError("dueOn")}
          </div>
          {later ? (
            <div className="grid min-w-0 content-start gap-1.5">
              <Label htmlFor={`${uid}-periodStart`}>Starts on</Label>
              <DatePicker
                id={`${uid}-periodStart`}
                label="Starts on"
                value={fields.periodStart}
                required
                disabled={disabled}
                invalid={Boolean(fieldErrors.periodStart)}
                describedBy={
                  fieldErrors.periodStart ? `${uid}-periodStart-error` : undefined
                }
                onChange={(day) => setField("periodStart", day)}
              />
              {fieldError("periodStart")}
            </div>
          ) : null}
          <div className="grid min-w-0 content-start gap-1.5">
            <Label htmlFor={`${uid}-attentionName`}>Attention</Label>
            <Input
              id={`${uid}-attentionName`}
              placeholder="Contact name"
              value={fields.attentionName}
              maxLength={QUOTATION_ATTENTION_MAX_LENGTH}
              disabled={disabled}
              {...invalid("attentionName")}
              onChange={(e) => setField("attentionName", e.target.value)}
            />
            {fieldError("attentionName")}
          </div>
        </div>
      </section>

      <section aria-labelledby={`${uid}-lines`} className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={`${uid}-lines`} className="text-sm font-medium">
            Lines
          </h3>
          {!locked && full ? (
            <p className="text-sm text-muted-foreground">Up to 50 lines</p>
          ) : null}
        </div>
        {itemsError ? (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{itemsError}</AlertDescription>
          </Alert>
        ) : null}
        {locked ? (
          <>
            <p className="text-sm text-muted-foreground">
              These are the lines the client accepted in{" "}
              {proforma.quotation?.number ?? "the quotation"}. They can&apos;t be
              changed here.
            </p>
            <QuotationLinesReadOnly
              lines={proforma.items}
              currency={proforma.currency}
              label="Proforma lines"
              hideHeading
            />
          </>
        ) : (
          <>
            <div className="-mx-1 overflow-x-auto px-1">
              <LineItemsTable
                lines={lines}
                errors={lineErrors}
                currency={proforma.currency}
                totalsFor={totals.line}
                pending={totals.pending}
                disabled={disabled}
                onChange={changeLine}
                onRemove={removeLine}
                onMove={moveLine}
                onReorder={reorderLine}
              />
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <PermissionGate module="CATALOG" action="view">
                <div className="w-full sm:w-72">
                  <AddServiceCombobox
                    id={`${uid}-add-service`}
                    interval={proforma.billingInterval}
                    currency={proforma.currency}
                    disabled={disabled || full}
                    onPick={addCatalog}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled || full}
                  onClick={() => packageDialog.show(true)}
                >
                  <HugeiconsIcon
                    icon={Add01Icon}
                    strokeWidth={2}
                    data-icon="inline-start"
                  />
                  Add package
                </Button>
              </PermissionGate>
              <Button
                type="button"
                variant="outline"
                disabled={disabled || full}
                onClick={() => addLine(customLine())}
              >
                <HugeiconsIcon
                  icon={Add01Icon}
                  strokeWidth={2}
                  data-icon="inline-start"
                />
                Add custom line
              </Button>
            </div>
          </>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={`${uid}-note`}>Note (printed on the proforma)</Label>
          <Textarea
            id={`${uid}-note`}
            rows={4}
            value={fields.note}
            maxLength={PROFORMA_NOTE_MAX_LENGTH}
            disabled={disabled}
            {...invalid("note")}
            onChange={(e) => setField("note", e.target.value)}
          />
          {fieldError("note")}
        </div>
        <QuotationTotals
          totals={locked ? proforma.totals : totals.totals}
          currency={proforma.currency}
          interval={proforma.billingInterval}
          showDiscounts={sameVatMode(locked ? proforma.items : lines)}
          pending={locked ? false : totals.pending}
          failed={locked ? false : totals.failed}
          incomplete={locked ? false : totals.incomplete}
          showPeriod={false}
          className="content-start"
        />
      </div>

      <div aria-live="polite" className="grid gap-3">
        {formError ? (
          <Alert variant="destructive">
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

      <div className="flex flex-wrap items-center justify-end gap-2 bg-card pt-4 max-md:border-t max-md:border-border/60 max-md:sticky max-md:bottom-[4.5rem] max-md:z-10 max-md:pb-3">
        {dirty ? (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={discard}
          >
            Discard changes
          </Button>
        ) : null}
        <Button type="submit" disabled={pending || !dirty}>
          {pending ? "Saving…" : "Save draft"}
        </Button>
      </div>

      <PackagePickerDialog
        open={packageDialog.open}
        interval={proforma.billingInterval}
        currency={proforma.currency}
        onClose={packageDialog.hide}
        onPick={addCatalog}
      />
      <UnsavedChangesDialog
        open={guard.open}
        description={`Your changes to ${proforma.number} have not been saved.`}
        onKeepEditing={guard.keepEditing}
        onDiscard={guard.discard}
      />
    </form>
  );
}
