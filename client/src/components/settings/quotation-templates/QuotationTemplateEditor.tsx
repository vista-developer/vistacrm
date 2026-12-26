"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon, ViewIcon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { BackButton } from "@/components/common/BackButton";
import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import { SettingRow } from "@/components/common/SettingRow";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { UnsavedChangesDialog } from "@/components/roles/UnsavedChangesDialog";
import { BrandImageField } from "@/components/settings/quotation-templates/BrandImageField";
import { ColorField } from "@/components/settings/quotation-templates/ColorField";
import {
  ArchiveTemplateDialog,
  DuplicateTemplateDialog,
} from "@/components/settings/quotation-templates/TemplateDialogs";
import { TemplateSectionList } from "@/components/settings/quotation-templates/TemplateSectionList";
import { useTemplatePreview } from "@/components/settings/quotation-templates/useTemplatePreview";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { isApiError } from "@/lib/api-error";
import { IMAGE_SLOTS } from "@/lib/brand-images";
import {
  TEMPLATE_COVER_LABEL_MAX_LENGTH,
  TEMPLATE_DEFAULT_FIELD_MAX_LENGTH,
  TEMPLATE_DESCRIPTION_MAX_LENGTH,
  TEMPLATE_NAME_MAX_LENGTH,
} from "@/lib/constants";
import {
  NO_ERRORS,
  changesFor,
  checkForm,
  contentFromForm,
  formFromTemplate,
  hasFormErrors,
  imagesInput,
  placeServerErrors,
  type FormErrors,
  type TemplateForm,
} from "@/lib/quotation-templates";
import {
  useGetQuotationTemplateQuery,
  useMakeDefaultQuotationTemplateMutation,
  useUnarchiveQuotationTemplateMutation,
  useUpdateQuotationTemplateMutation,
} from "@/store/api/quotationTemplatesApi";
import type { PricingStyle, QuotationTemplateDetail } from "@/types";

const PRICING_CHOICES = [
  { value: "SIMPLE", label: "Simple" },
  { value: "DETAILED", label: "Detailed" },
] as const;

const PRICING_HINT: Record<PricingStyle, string> = {
  SIMPLE:
    "Number, service, quantity and amount, then Gross total, Discount, VAT and Total amount.",
  DETAILED:
    "Quantity, unit price, discount, net, VAT and total for every line.",
};

/** `/settings/quotation-templates/[id]`: loads the template and shows the editor. */
export function QuotationTemplateEditor({ id }: { id: string }) {
  const { currentData, data, isLoading, isError, isFetching, error, refetch } =
    useGetQuotationTemplateQuery(id, { refetchOnMountOrArgChange: true });
  const template = currentData ?? (isError ? undefined : data);
  const notFound = isError && isApiError(error) && error.status === 404;

  return (
    <div className="flex flex-col gap-4">
      <BackButton
        href="/settings/quotation-templates"
        label="quotation templates"
        showBackTo
      />
      {isLoading ? (
        <ContentSurface>
          <div
            aria-busy="true"
            aria-label="Loading template"
            className="flex flex-col gap-3"
          >
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        </ContentSurface>
      ) : !template ? (
        <ContentSurface className="flex flex-col items-start gap-3">
          <Alert variant="destructive">
            <AlertTitle>
              {notFound
                ? "This template no longer exists"
                : "The template could not be loaded"}
            </AlertTitle>
            <AlertDescription>
              {notFound
                ? "It may belong to another company or have been removed."
                : "Something went wrong. Try again."}
            </AlertDescription>
          </Alert>
          {notFound ? null : (
            <Button
              variant="secondary"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              Retry
            </Button>
          )}
        </ContentSurface>
      ) : (
        <>
          {isError ? (
            <Alert variant="destructive">
              <AlertTitle>The template could not be refreshed</AlertTitle>
              <AlertDescription className="flex flex-wrap items-center gap-3">
                What you see may be out of date.
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void refetch()}
                  disabled={isFetching}
                >
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          <EditorBody
            key={template.updatedAt}
            template={template}
            onReload={() => void refetch()}
          />
        </>
      )}
    </div>
  );
}

function EditorBody({
  template,
  onReload,
}: {
  template: QuotationTemplateDetail;
  onReload: () => void;
}) {
  const uid = useId();
  const router = useRouter();
  const [update] = useUpdateQuotationTemplateMutation();
  const [makeDefault] = useMakeDefaultQuotationTemplateMutation();
  const [unarchive] = useUnarchiveQuotationTemplateMutation();
  const preview = useTemplatePreview();
  const duplicateDialog = useExitableDialog<{ id: string; name: string }>();
  const archiveDialog = useExitableDialog<{
    id: string;
    name: string;
    updatedAt: string;
  }>();

  const [base] = useState(() => formFromTemplate(template));
  const [form, setForm] = useState<TemplateForm>(base);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [failure, setFailure] = useState<{ message: string; stale: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const [working, setWorking] = useState(false);
  const submitting = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const changes = changesFor(base, form);
  const dirty = Object.keys(changes).length > 0;
  const guard = useUnsavedChangesGuard(dirty);
  const readOnly = template.archived;
  const locked = readOnly || pending;

  function set<K extends keyof TemplateForm>(key: K, value: TemplateForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) =>
      prev.fields[key as string]
        ? { ...prev, fields: { ...prev.fields, [key]: "" } }
        : prev,
    );
  }

  const fieldError = (key: string) => errors.fields[key] || undefined;
  const errorText = (key: string) =>
    fieldError(key) ? (
      <p id={`${uid}-${key}-error`} role="alert" className="text-sm text-destructive">
        {fieldError(key)}
      </p>
    ) : null;
  const invalid = (key: string) =>
    fieldError(key)
      ? { "aria-invalid": true as const, "aria-describedby": `${uid}-${key}-error` }
      : {};

  function focusFirstError() {
    requestAnimationFrame(() =>
      formRef.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus(),
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !dirty || readOnly) return;
    setFailure(null);
    const found = checkForm(form);
    setErrors(found);
    if (hasFormErrors(found)) {
      focusFirstError();
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      await update({ id: template.id, version: template.updatedAt, body: changes }).unwrap();
      toast.success("Template saved");
    } catch (error) {
      if (!isApiError(error)) {
        setFailure({ message: "Could not save. Try again.", stale: false });
        return;
      }
      if (error.status === 412) {
        setFailure({
          message: "This template was just changed. Reload and try again.",
          stale: true,
        });
        return;
      }
      const placed = placeServerErrors(error.fieldErrors ?? {}, form.sections);
      setErrors(placed);
      const placedAny = hasFormErrors(placed);
      setFailure(
        placedAny
          ? null
          : { message: error.message, stale: error.status === 409 || error.status === 404 },
      );
      if (placedAny) focusFirstError();
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function startPreview() {
    const found = checkForm(form);
    setErrors(found);
    if (hasFormErrors(found)) {
      setFailure({
        message: "Fix the highlighted fields to make a preview.",
        stale: false,
      });
      focusFirstError();
      return;
    }
    setFailure(null);
    void preview.start({
      templateId: template.id,
      numberPrefix: form.numberPrefix.trim() || null,
      primaryColor: form.primaryColor.toUpperCase(),
      accentColor: form.accentColor.toUpperCase(),
      pricingStyle: form.pricingStyle,
      content: contentFromForm(form),
      images: imagesInput(form),
    });
  }

  async function runAction(action: () => Promise<unknown>, done: string) {
    if (working) return;
    setWorking(true);
    try {
      await action();
      toast.success(done);
    } catch (error) {
      toast.error(
        isApiError(error) ? error.message : "Something went wrong. Try again.",
      );
    } finally {
      setWorking(false);
    }
  }

  const a = template.actions;
  const menuBlocked = dirty;

  return (
    <>
      <ContentSurface className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <h2 className="truncate text-lg font-semibold">{template.name}</h2>
          {template.isDefault ? <Badge variant="secondary">Default</Badge> : null}
          {template.archived ? <Badge variant="outline">Archived</Badge> : null}
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={preview.making || pending}
            onClick={startPreview}
          >
            <HugeiconsIcon icon={ViewIcon} strokeWidth={2} data-icon="inline-start" />
            {preview.making ? "Making…" : "Preview PDF"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={`More actions for ${template.name}`}
                />
              }
            >
              <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {menuBlocked ? (
                <DropdownMenuLabel className="whitespace-normal">
                  Save or discard your changes first
                </DropdownMenuLabel>
              ) : null}
              <DropdownMenuGroup>
                <DropdownMenuItem
                  disabled={menuBlocked || working}
                  onClick={() =>
                    duplicateDialog.show({ id: template.id, name: template.name })
                  }
                >
                  Duplicate
                </DropdownMenuItem>
                {a.makeDefault ? (
                  <DropdownMenuItem
                    disabled={menuBlocked || working}
                    onClick={() =>
                      void runAction(
                        () => makeDefault({ id: template.id, version: template.updatedAt }).unwrap(),
                        `${template.name} is now the default`,
                      )
                    }
                  >
                    Make default
                  </DropdownMenuItem>
                ) : null}
                {a.archive ? (
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={menuBlocked || working}
                    onClick={() =>
                      archiveDialog.show({
                        id: template.id,
                        name: template.name,
                        updatedAt: template.updatedAt,
                      })
                    }
                  >
                    Archive
                  </DropdownMenuItem>
                ) : null}
                {a.unarchive ? (
                  <DropdownMenuItem
                    disabled={menuBlocked || working}
                    onClick={() =>
                      void runAction(
                        () => unarchive({ id: template.id, version: template.updatedAt }).unwrap(),
                        `${template.name} unarchived`,
                      )
                    }
                  >
                    Unarchive
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </ContentSurface>

      <ContentSurface>
        {readOnly ? (
          <Alert className="mb-4">
            <AlertTitle>This template is archived</AlertTitle>
            <AlertDescription>
              Unarchive it from the menu to edit it. Quotations already made from it keep their content.
            </AlertDescription>
          </Alert>
        ) : null}
        <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="divide-y">
            <SettingRow
              id={`${uid}-details`}
              title="Details"
              hint="The name staff see when they choose a template."
            >
              <div className="grid max-w-xl gap-4">
                <div className="grid gap-1.5">
                  <Label htmlFor={`${uid}-name`}>Name</Label>
                  <Input
                    id={`${uid}-name`}
                    value={form.name}
                    maxLength={TEMPLATE_NAME_MAX_LENGTH}
                    disabled={locked}
                    {...invalid("name")}
                    onChange={(e) => set("name", e.target.value)}
                  />
                  {errorText("name")}
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${uid}-description`}>Description</Label>
                  <Textarea
                    id={`${uid}-description`}
                    rows={2}
                    value={form.description}
                    maxLength={TEMPLATE_DESCRIPTION_MAX_LENGTH}
                    disabled={locked}
                    {...invalid("description")}
                    onChange={(e) => set("description", e.target.value)}
                  />
                  {errorText("description")}
                </div>
                <div className="grid max-w-xs gap-1.5">
                  <Label htmlFor={`${uid}-numberPrefix`}>Number prefix</Label>
                  <Input
                    id={`${uid}-numberPrefix`}
                    value={form.numberPrefix}
                    maxLength={10}
                    disabled={locked}
                    autoCapitalize="characters"
                    className="uppercase"
                    {...invalid("numberPrefix")}
                    onChange={(e) => set("numberPrefix", e.target.value.toUpperCase())}
                  />
                  <p className="text-sm text-muted-foreground">
                    Replaces {"{PREFIX}"} in the quotation number, for example VAT.
                    Leave empty to use the prefix in Settings &gt; Quotations.
                  </p>
                  {errorText("numberPrefix")}
                </div>
              </div>
            </SettingRow>

            <SettingRow
              id={`${uid}-brand`}
              title="Brand"
              hint="Two colours used for headings, table headers and the cover artwork."
            >
              <div className="grid max-w-xl gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <ColorField
                    label="Primary colour"
                    value={form.primaryColor}
                    disabled={locked}
                    error={fieldError("primaryColor")}
                    onChange={(value) => set("primaryColor", value)}
                  />
                  <ColorField
                    label="Accent colour"
                    value={form.accentColor}
                    disabled={locked}
                    error={fieldError("accentColor")}
                    onChange={(value) => set("accentColor", value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <span className="text-sm font-medium" id={`${uid}-pricing-label`}>
                    Pricing table
                  </span>
                  <ChoiceButtons<PricingStyle>
                    label="Pricing table"
                    options={PRICING_CHOICES}
                    value={form.pricingStyle}
                    disabled={locked}
                    onChange={(next) => set("pricingStyle", next)}
                  />
                  <p className="text-sm text-muted-foreground">
                    {PRICING_HINT[form.pricingStyle]} Figures always come from the quotation.
                  </p>
                  {errorText("pricingStyle")}
                </div>
              </div>
            </SettingRow>

            <SettingRow
              id={`${uid}-images`}
              title="Images"
              hint="Pictures printed on the quotation. Uploaded images go to a library, so another template can use them too."
            >
              <div className="grid gap-6">
                <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                  {IMAGE_SLOTS.map(({ slot }) => (
                    <BrandImageField
                      key={slot}
                      slot={slot}
                      value={form.images[slot]}
                      disabled={locked}
                      error={fieldError(`images.${slot}`)}
                      onChange={(image) =>
                        setForm((prev) => ({
                          ...prev,
                          images: { ...prev.images, [slot]: image },
                        }))
                      }
                    />
                  ))}
                </div>
                <p className="text-sm text-muted-foreground">
                  The logo comes from Settings &gt; Company profile
                  <PermissionGate module="SETTINGS" action="configure">
                    {" "}
                    (
                    <Link
                      href="/settings/company"
                      className="underline underline-offset-4"
                    >
                      change the logo
                    </Link>
                    )
                  </PermissionGate>
                  .
                </p>
              </div>
            </SettingRow>

            <SettingRow
              id={`${uid}-cover`}
              title="Cover and defaults"
              hint="The labels on the cover page, and the service title and contract period new quotations start with."
            >
              <div className="grid max-w-xl gap-4 sm:grid-cols-2">
                {(
                  [
                    ["submittedToLabel", "“Submitted to” label", TEMPLATE_COVER_LABEL_MAX_LENGTH],
                    ["serviceLabel", "“Service” label", TEMPLATE_COVER_LABEL_MAX_LENGTH],
                  ] as const
                ).map(([key, label, max]) => (
                  <div key={key} className="grid gap-1.5">
                    <Label htmlFor={`${uid}-${key}`}>{label}</Label>
                    <Input
                      id={`${uid}-${key}`}
                      value={form[key]}
                      maxLength={max}
                      disabled={locked}
                      {...invalid(key)}
                      onChange={(e) => set(key, e.target.value)}
                    />
                    {errorText(key)}
                  </div>
                ))}
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor={`${uid}-serviceTitle`}>Default service title</Label>
                  <Input
                    id={`${uid}-serviceTitle`}
                    value={form.serviceTitle}
                    maxLength={TEMPLATE_DEFAULT_FIELD_MAX_LENGTH}
                    disabled={locked}
                    {...invalid("serviceTitle")}
                    onChange={(e) => set("serviceTitle", e.target.value)}
                  />
                  {errorText("serviceTitle")}
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor={`${uid}-contractPeriod`}>Default contract period</Label>
                  <Input
                    id={`${uid}-contractPeriod`}
                    value={form.contractPeriod}
                    maxLength={TEMPLATE_DEFAULT_FIELD_MAX_LENGTH}
                    placeholder="12 months"
                    disabled={locked}
                    {...invalid("contractPeriod")}
                    onChange={(e) => set("contractPeriod", e.target.value)}
                  />
                  {errorText("contractPeriod")}
                </div>
              </div>
            </SettingRow>

            <SettingRow
              id={`${uid}-sections`}
              title="Sections"
              hint="The parts of the quotation, in order. Switch a section off to leave it out. A salesperson can change only the service title, contract period, introduction, scope and terms of their own quotation."
            >
              <TemplateSectionList
                sections={form.sections}
                errors={errors.sections}
                disabled={locked}
                onChange={(sections) => {
                  set("sections", sections);
                  setErrors((prev) =>
                    Object.keys(prev.sections).length > 0
                      ? { ...prev, sections: {} }
                      : prev,
                  );
                }}
              />
            </SettingRow>
          </div>

          <div aria-live="polite" className="grid gap-3">
            {errors.general.length > 0 ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>
                  {errors.general.map((message) => (
                    <span key={message} className="block">
                      {message}
                    </span>
                  ))}
                </AlertDescription>
              </Alert>
            ) : null}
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

          {readOnly ? null : (
            <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 bg-card pt-4 pb-1 max-md:bottom-[4.5rem] max-md:pb-3">
              {dirty ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    setForm(base);
                    setErrors(NO_ERRORS);
                    setFailure(null);
                  }}
                >
                  Discard changes
                </Button>
              ) : null}
              <Button type="submit" disabled={pending || !dirty}>
                {pending ? "Saving…" : "Save"}
              </Button>
            </div>
          )}
        </form>
      </ContentSurface>

      {preview.dialogs}
      <DuplicateTemplateDialog
        open={duplicateDialog.open}
        session={duplicateDialog.session}
        template={duplicateDialog.value}
        onClose={duplicateDialog.hide}
        onExited={duplicateDialog.clear}
        onDuplicated={(copy) => router.push(`/settings/quotation-templates/${copy.id}`)}
      />
      <ArchiveTemplateDialog
        open={archiveDialog.open}
        session={archiveDialog.session}
        template={archiveDialog.value}
        onClose={archiveDialog.hide}
        onExited={archiveDialog.clear}
      />
      <UnsavedChangesDialog
        open={guard.open}
        description={`Your changes to ${template.name} have not been saved.`}
        onKeepEditing={guard.keepEditing}
        onDiscard={guard.discard}
      />
    </>
  );
}
