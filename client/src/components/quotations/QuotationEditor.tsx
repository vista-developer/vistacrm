"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { arrayMove } from "@dnd-kit/sortable";
import { toast } from "sonner";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import { DatePicker } from "@/components/common/DatePicker";
import { OptionSelect } from "@/components/common/OptionSelect";
import { AddServiceCombobox } from "@/components/quotations/AddServiceCombobox";
import { LineItemsTable } from "@/components/quotations/LineItemsTable";
import { ChangeTemplateDialog } from "@/components/quotations/ChangeTemplateDialog";
import { PackagePickerDialog } from "@/components/quotations/PackagePickerDialog";
import {
  NO_DOCUMENT_ERRORS,
  QuotationDocumentFields,
  type DocumentErrors,
} from "@/components/quotations/QuotationDocumentFields";
import { QuotationTotals } from "@/components/quotations/QuotationTotals";
import { UnsavedChangesDialog } from "@/components/roles/UnsavedChangesDialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useQuotationTotals } from "@/hooks/useQuotationTotals";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { isApiError } from "@/lib/api-error";
import { FREQUENCY_LABEL, INTERVAL_ORDER } from "@/lib/catalog";
import {
  QUOTATION_ATTENTION_MAX_LENGTH,
  QUOTATION_DOCUMENT_BLOCKS_MAX,
  QUOTATION_DOCUMENT_FIELD_MAX_LENGTH,
  QUOTATION_ITEMS_MAX,
} from "@/lib/constants";
import {
  blockKeyFromServerPath,
  checkBlocks,
  cleanBlocks,
  type BlockDraft,
} from "@/lib/document-blocks";
import { currencyLabel } from "@/lib/money";
import {
  DOCUMENT_SECTIONS,
  blocksFromServer,
  catalogLine,
  changesFor,
  checkLine,
  customLine,
  fieldsFromServer,
  hasErrors,
  lineFromServer,
  linesSignature,
  sameVatMode,
  totalsFromServer,
  type DocumentBlocks,
  type DocumentSection,
  type EditorFields,
  type LineDraft,
  type LineErrors,
} from "@/lib/quotation-draft";
import { versionLabel } from "@/lib/quotations";
import { useListCurrencyOptionsQuery } from "@/store/api/settingsApi";
import { useUpdateQuotationMutation } from "@/store/api/quotationsApi";
import type { BillingInterval, CatalogOption, QuotationDetail } from "@/types";

const INTERVAL_CHOICES = INTERVAL_ORDER.map((value) => ({
  value,
  label: FREQUENCY_LABEL[value],
}));

type FieldKey =
  | "currency"
  | "billingInterval"
  | "validUntil"
  | "attentionName"
  | "serviceTitle"
  | "contractPeriod";
type FieldErrors = Partial<Record<FieldKey, string>>;

/** API fields the form places next to their input. Everything else shows above the footer. */
const SERVER_FIELDS: readonly string[] = [
  "currency",
  "billingInterval",
  "validUntil",
  "attentionName",
  "serviceTitle",
  "contractPeriod",
];

/**
 * The draft editor: details, lines, totals and the document texts in one form. The figures typed are text;
 * net, VAT and totals come from the server (`useQuotationTotals`). Save sends only what changed
 * (`items` whole when any line changed) with the `updatedAt` last read as `If-Match`. The parent
 * keys it by `quotation.updatedAt`, so a reload or a save starts from what is stored.
 */
export function QuotationEditor({
  quotation,
  onReload,
}: {
  quotation: QuotationDetail;
  onReload: () => void;
}) {
  const uid = useId();
  const today = useCompanyToday();
  const [update] = useUpdateQuotationMutation();
  const currencies = useListCurrencyOptionsQuery();
  const packageDialog = useExitableDialog<true>();
  const templateDialog = useExitableDialog<true>();

  const [saved] = useState(() => ({
    fields: fieldsFromServer(quotation),
    lines: quotation.items.map(lineFromServer),
    blocks: blocksFromServer(quotation),
  }));
  const [fields, setFields] = useState<EditorFields>(saved.fields);
  const [lines, setLines] = useState<LineDraft[]>(saved.lines);
  const [blocks, setBlocks] = useState<DocumentBlocks>(saved.blocks);
  const [docErrors, setDocErrors] = useState<DocumentErrors>(NO_DOCUMENT_ERRORS);
  const [lineErrors, setLineErrors] = useState<Record<string, LineErrors>>({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [pending, setPending] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const submitting = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const changes = changesFor(saved, { fields, lines, blocks });
  const dirty = Object.keys(changes).length > 0;
  const guard = useUnsavedChangesGuard(dirty);
  const linesUnchanged =
    linesSignature(lines) === linesSignature(saved.lines) &&
    fields.currency === saved.fields.currency;

  const totals = useQuotationTotals({
    currency: fields.currency,
    lines,
    saved: {
      totals: totalsFromServer(quotation),
      keys: quotation.items.map((item) => item.id),
    },
    unchanged: linesUnchanged,
  });

  const activeCurrencies = currencies.data?.active ?? [];
  const currencyOptions = (
    activeCurrencies.includes(saved.fields.currency)
      ? activeCurrencies
      : [saved.fields.currency, ...activeCurrencies]
  ).map((code) => ({
    value: code,
    label:
      code === saved.fields.currency && !activeCurrencies.includes(code)
        ? `${currencyLabel(code)} (turned off)`
        : currencyLabel(code),
  }));

  const full = lines.length >= QUOTATION_ITEMS_MAX;
  const disabled = pending;

  function setField<K extends FieldKey>(key: K, value: EditorFields[K]) {
    setFields((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function setSectionBlocks(section: DocumentSection, next: BlockDraft[]) {
    setBlocks((prev) => ({ ...prev, [section]: next }));
    setDocErrors((prev) =>
      Object.keys(prev.blocks[section]).length > 0 || prev.sections[section]
        ? {
            ...prev,
            sections: { ...prev.sections, [section]: undefined },
            blocks: { ...prev.blocks, [section]: {} },
          }
        : prev,
    );
  }

  function addLine(line: LineDraft) {
    if (lines.length >= QUOTATION_ITEMS_MAX) return;
    setLines((prev) => [...prev, line]);
    setItemsError(null);
    setAnnouncement(`Added ${line.name.trim() || "a custom line"}`);
  }

  function addCatalog(option: CatalogOption) {
    addLine(catalogLine(option, fields.billingInterval, fields.currency));
  }

  function changeLine(key: string, patch: Partial<LineDraft>) {
    setLines((prev) =>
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
    setLines((prev) => prev.filter((line) => line.key !== key));
    setLineErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setAnnouncement("Line removed");
  }

  function moveLine(key: string, direction: -1 | 1) {
    setLines((prev) => {
      const from = prev.findIndex((line) => line.key === key);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      return arrayMove(prev, from, to);
    });
  }

  function reorderLine(key: string, toIndex: number) {
    setLines((prev) => {
      const from = prev.findIndex((line) => line.key === key);
      return from < 0 ? prev : arrayMove(prev, from, toIndex);
    });
  }

  function discard() {
    setFields(saved.fields);
    setLines(saved.lines);
    setBlocks(saved.blocks);
    setDocErrors(NO_DOCUMENT_ERRORS);
    setLineErrors({});
    setFieldErrors({});
    setItemsError(null);
    setFormError(null);
    setStale(false);
  }

  /** After the errors are drawn, focus the first invalid control. */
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
    if (fields.validUntil && fields.validUntil < today) {
      found.validUntil = "Choose today or a later date";
    }
    if (!fields.validUntil) found.validUntil = "Choose a date";
    if (fields.attentionName.trim().length > QUOTATION_ATTENTION_MAX_LENGTH) {
      found.attentionName = `Use ${QUOTATION_ATTENTION_MAX_LENGTH} characters or fewer`;
    }
    for (const key of ["serviceTitle", "contractPeriod"] as const) {
      if (fields[key].trim().length > QUOTATION_DOCUMENT_FIELD_MAX_LENGTH) {
        found[key] = `Use ${QUOTATION_DOCUMENT_FIELD_MAX_LENGTH} characters or fewer`;
      }
    }
    const foundDocument: DocumentErrors = {
      sections: {},
      blocks: { intro: {}, scope: {}, terms: {} },
    };
    for (const section of DOCUMENT_SECTIONS) {
      const value = blocks[section];
      if (!value) continue;
      const cleaned = cleanBlocks(value);
      if (cleaned.length > QUOTATION_DOCUMENT_BLOCKS_MAX) {
        foundDocument.sections[section] = `Use ${QUOTATION_DOCUMENT_BLOCKS_MAX} blocks or fewer`;
      }
      foundDocument.blocks[section] = checkBlocks(cleaned);
    }
    const documentInvalid = DOCUMENT_SECTIONS.some(
      (section) =>
        foundDocument.sections[section] ||
        Object.keys(foundDocument.blocks[section]).length > 0,
    );
    const byLine: Record<string, LineErrors> = {};
    for (const line of lines) {
      const errors = checkLine(line);
      if (hasErrors(errors)) byLine[line.key] = errors;
    }
    setFieldErrors(found);
    setLineErrors(byLine);
    setDocErrors({
      ...foundDocument,
      serviceTitle: found.serviceTitle,
      contractPeriod: found.contractPeriod,
    });
    if (
      Object.keys(found).length > 0 ||
      Object.keys(byLine).length > 0 ||
      documentInvalid
    ) {
      focusFirstError();
      return;
    }

    submitting.current = true;
    setPending(true);
    try {
      await update({
        id: quotation.id,
        dealId: quotation.deal.id,
        updatedAt: quotation.updatedAt,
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
        setFormError("This quotation was just changed. Reload and try again.");
        return;
      }
      if (failure.status === 404) {
        setFormError("This quotation no longer exists.");
        setStale(true);
        return;
      }
      if (failure.status === 409) setStale(true);
      const placed: FieldErrors = {};
      let items: string | null = null;
      const placedDocument: DocumentErrors = {
        sections: {},
        blocks: { intro: {}, scope: {}, terms: {} },
      };
      let documentPlaced = false;
      for (const [name, messages] of Object.entries(failure.fieldErrors ?? {})) {
        const message = messages[0];
        if (!message) continue;
        const section = DOCUMENT_SECTIONS.find(
          (s) => name === s || name.startsWith(`${s}[`) || name.startsWith(`${s}.`),
        );
        if (SERVER_FIELDS.includes(name)) placed[name as FieldKey] = message;
        else if (section) {
          documentPlaced = true;
          const key = blockKeyFromServerPath(name);
          if (key) placedDocument.blocks[section][key] = message;
          else placedDocument.sections[section] = message;
        } else if (name === "items" || name.startsWith("items")) items = message;
      }
      setFieldErrors(placed);
      setItemsError(items);
      setDocErrors({
        ...placedDocument,
        serviceTitle: placed.serviceTitle,
        contractPeriod: placed.contractPeriod,
      });
      setFormError(
        Object.keys(placed).length > 0 || items || documentPlaced
          ? null
          : failure.message,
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="grid min-w-0 content-start gap-1.5">
            <Label htmlFor={`${uid}-currency`}>Currency</Label>
            <OptionSelect
              id={`${uid}-currency`}
              value={fields.currency}
              options={currencyOptions}
              disabled={disabled}
              invalid={Boolean(fieldErrors.currency)}
              onChange={(code) => setField("currency", code)}
            />
            {fieldError("currency")}
          </div>
          <div className="grid min-w-0 content-start gap-1.5">
            <span className="text-sm font-medium">Billing period</span>
            <ChoiceButtons<BillingInterval>
              label="Billing period"
              options={INTERVAL_CHOICES}
              value={fields.billingInterval}
              disabled={disabled}
              onChange={(next) => setField("billingInterval", next)}
            />
            {fieldError("billingInterval")}
          </div>
          <div className="grid min-w-0 content-start gap-1.5">
            <Label htmlFor={`${uid}-validUntil`}>Valid until</Label>
            <DatePicker
              id={`${uid}-validUntil`}
              label="Valid until"
              value={fields.validUntil}
              min={today}
              required
              disabled={disabled}
              invalid={Boolean(fieldErrors.validUntil)}
              describedBy={
                fieldErrors.validUntil ? `${uid}-validUntil-error` : undefined
              }
              onChange={(day) => setField("validUntil", day)}
            />
            {fieldError("validUntil")}
          </div>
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
          {full ? (
            <p className="text-sm text-muted-foreground">Up to 50 lines</p>
          ) : null}
        </div>
        {itemsError ? (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{itemsError}</AlertDescription>
          </Alert>
        ) : null}
        <div className="-mx-1 overflow-x-auto px-1">
          <LineItemsTable
            lines={lines}
            errors={lineErrors}
            currency={fields.currency}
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
                interval={fields.billingInterval}
                currency={fields.currency}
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
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="max-lg:hidden" aria-hidden="true" />
        <QuotationTotals
          totals={totals.totals}
          currency={fields.currency}
          interval={fields.billingInterval}
          showDiscounts={sameVatMode(lines)}
          pending={totals.pending}
          failed={totals.failed}
          incomplete={totals.incomplete}
          className="content-start"
        />
      </div>

      {quotation.document ? (
        <QuotationDocumentFields
          uid={uid}
          document={quotation.document}
          canChangeTemplate={quotation.actions.changeTemplate}
          onChangeTemplate={() => templateDialog.show(true)}
          serviceTitle={fields.serviceTitle}
          contractPeriod={fields.contractPeriod}
          onServiceTitle={(value) => setField("serviceTitle", value)}
          onContractPeriod={(value) => setField("contractPeriod", value)}
          blocks={blocks}
          onBlocks={setSectionBlocks}
          errors={{
            ...docErrors,
            serviceTitle: fieldErrors.serviceTitle ?? docErrors.serviceTitle,
            contractPeriod: fieldErrors.contractPeriod ?? docErrors.contractPeriod,
          }}
          disabled={disabled}
        />
      ) : null}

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
        interval={fields.billingInterval}
        currency={fields.currency}
        onClose={packageDialog.hide}
        onPick={addCatalog}
      />
      <ChangeTemplateDialog
        open={templateDialog.open}
        session={templateDialog.session}
        quotation={templateDialog.value ? quotation : null}
        dirty={dirty}
        onClose={templateDialog.hide}
        onExited={templateDialog.clear}
        onReload={onReload}
      />
      <UnsavedChangesDialog
        open={guard.open}
        description={`Your changes to ${versionLabel(quotation.number, quotation.version)} have not been saved.`}
        onKeepEditing={guard.keepEditing}
        onDiscard={guard.discard}
      />
    </form>
  );
}
