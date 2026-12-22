"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Controller,
  useForm,
  useWatch,
  type FieldErrors,
  type Resolver,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { AccountSelect } from "@/components/accounts/AccountSelect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { DatePicker } from "@/components/common/DatePicker";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { OwnerSelect } from "@/components/common/OwnerSelect";
import {
  sameTagValues,
  TagPicker,
  toTagRequest,
  type TagPickerValue,
} from "@/components/common/TagPicker";
import { CatalogItemPicker } from "@/components/catalog/CatalogItemPicker";
import {
  DealContactSelect,
  type DealContactOption,
} from "@/components/deals/DealContactSelect";
import {
  DealValueFields,
  currencyNotReady,
  type DealValueState,
} from "@/components/deals/DealValueFields";
import { useDealCatalogLink } from "@/hooks/useDealCatalogLink";
import { usePermission } from "@/hooks/usePermission";
import { DEAL_TAGS_MAX, DEAL_TITLE_MAX_LENGTH } from "@/lib/constants";
import {
  AMOUNT_PATTERN,
  NO_COMPANY_ACCESS,
  NO_CONTACT_ACCESS,
} from "@/lib/deals";
import { isApiError } from "@/lib/api-error";
import { applyApiError } from "@/lib/form-errors";
import { can } from "@/lib/permissions";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListCurrencyOptionsQuery } from "@/store/api/settingsApi";
import {
  useCreateDealMutation,
  useGetDealQuery,
  useUpdateDealMutation,
} from "@/store/api/dealsApi";
import type {
  AccountOption,
  AssigneeOption,
  BillingInterval,
  CreateDealRequest,
  DealCatalogLink,
  DealDetail,
  UpdateDealRequest,
  VatMode,
} from "@/types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const dealSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Enter a title")
    .max(
      DEAL_TITLE_MAX_LENGTH,
      `Title must be ${DEAL_TITLE_MAX_LENGTH} characters or fewer`,
    ),
  account: z.custom<AccountOption | null>(),
  contact: z.custom<DealContactOption | null>(),
  amount: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || AMOUNT_PATTERN.test(v),
      "Enter an amount like 12500 or 12500.50",
    ),
  currency: z.string(),
  billingInterval: z.custom<BillingInterval>(),
  vatMode: z.custom<VatMode>(),
  expectedCloseDate: z
    .string()
    .refine((v) => v === "" || DATE_RE.test(v), "Enter a valid date"),
  tags: z
    .array(z.custom<TagPickerValue>())
    .max(DEAL_TAGS_MAX, `Up to ${DEAL_TAGS_MAX} tags`),
  owner: z.custom<AssigneeOption | null>(),
});

type DealFormValues = z.infer<typeof dealSchema>;

const baseResolver = zodResolver(dealSchema);

const EMPTY: DealFormValues = {
  title: "",
  account: null,
  contact: null,
  amount: "",
  currency: "",
  billingInterval: "ONE_TIME",
  vatMode: "ADDED",
  expectedCloseDate: "",
  tags: [],
  owner: null,
};

const API_FIELDS = [
  "title",
  "amount",
  "currency",
  "billingInterval",
  "vatMode",
  "expectedCloseDate",
  "accountId",
  "primaryContactId",
  "ownerId",
  "tagIds",
  "tagNames",
] as const;

function toFormValues(deal: DealDetail): DealFormValues {
  return {
    title: deal.title,
    account: deal.account
      ? { id: deal.account.id, name: deal.account.name, domain: null }
      : null,
    contact: deal.contact
      ? { id: deal.contact.id, name: deal.contact.name }
      : null,
    amount: deal.amount ?? "",
    currency: deal.currency,
    billingInterval: deal.billingInterval,
    vatMode: deal.vatMode,
    expectedCloseDate: deal.expectedCloseDate ?? "",
    tags: deal.tags.map((t) => ({ id: t.id, name: t.name, color: t.color })),
    owner: null,
  };
}

const textOrNull = (value: string): string | null =>
  value.trim() === "" ? null : value.trim();

function toCreateRequest(
  v: DealFormValues,
  myId: string | undefined,
  link: DealCatalogLink,
): CreateDealRequest {
  const request: CreateDealRequest = {
    title: v.title.trim(),
    accountId: v.account?.id ?? "",
    currency: v.currency,
    billingInterval: v.billingInterval,
    vatMode: v.vatMode,
    ...link,
  };
  const amount = textOrNull(v.amount);
  if (amount !== null) request.amount = amount;
  if (v.expectedCloseDate) request.expectedCloseDate = v.expectedCloseDate;
  if (v.contact) request.primaryContactId = v.contact.id;
  if (v.owner && v.owner.id !== myId) request.ownerId = v.owner.id;
  if (v.tags.length > 0) Object.assign(request, toTagRequest(v.tags));
  return request;
}

/** Edit sends only what the user changed. A cleared optional field sends `null`. */
function toUpdateRequest(
  v: DealFormValues,
  base: DealFormValues,
  lockedLinks: boolean,
  link: DealCatalogLink,
): UpdateDealRequest {
  const request: UpdateDealRequest = { ...link };
  if (v.title.trim() !== base.title.trim()) request.title = v.title.trim();
  if (v.amount.trim() !== base.amount.trim())
    request.amount = textOrNull(v.amount);
  if (v.currency !== base.currency) request.currency = v.currency;
  if (v.billingInterval !== base.billingInterval)
    request.billingInterval = v.billingInterval;
  if (v.vatMode !== base.vatMode) request.vatMode = v.vatMode;
  if (v.expectedCloseDate !== base.expectedCloseDate)
    request.expectedCloseDate = v.expectedCloseDate || null;
  if (!lockedLinks) {
    const accountChanged = v.account?.id !== base.account?.id;
    if (accountChanged && v.account) request.accountId = v.account.id;
    // A changed company clears the contact on the server unless one is sent.
    if (accountChanged || v.contact?.id !== base.contact?.id)
      request.primaryContactId = v.contact?.id ?? null;
  }
  if (!sameTagValues(v.tags, base.tags))
    Object.assign(request, toTagRequest(v.tags));
  return request;
}

function DealForm({
  deal,
  defaultAccount,
  onClose,
  onCreated,
  onBusyChange,
}: {
  deal?: DealDetail;
  defaultAccount?: AccountOption;
  onClose: () => void;
  onCreated?: (deal: DealDetail) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const editing = Boolean(deal);
  // A company the reader cannot see: it and its contact are shown but cannot be changed.
  const linksLocked = Boolean(deal) && deal?.account === null;
  // An accepted quotation owns the price while it stays accepted (the server refuses changes).
  const priceLocked = Boolean(deal?.valueFromQuotation);
  const { data: me } = useGetMeQuery();
  const canViewContacts = usePermission("CONTACTS", "view");
  const currencyOptions = useListCurrencyOptionsQuery();
  const [createDeal, { isLoading: creating }] = useCreateDealMutation();
  const [updateDeal, { isLoading: updating }] = useUpdateDealMutation();
  const requesting = creating || updating;
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const canChooseOwner =
    !editing &&
    can(me, "DEALS", "assign") &&
    (me?.isSuperAdmin || me?.permissions.DEALS?.scope !== "OWN");
  const myself = useMemo<AssigneeOption | null>(
    () =>
      me
        ? {
            id: me.user.id,
            name: me.user.name,
            roleName: me.role.name,
            invited: false,
          }
        : null,
    [me],
  );

  // What the form opened with; a background refetch of the deal never changes it.
  const [base] = useState<DealFormValues>(() =>
    deal
      ? toFormValues(deal)
      : { ...EMPTY, account: defaultAccount ?? null, owner: myself },
  );

  const resolver: Resolver<DealFormValues> = useMemo(
    () => async (values, context, options) => {
      const result = await baseResolver(values, context, options);
      const errors: FieldErrors<DealFormValues> = {
        ...("errors" in result ? result.errors : {}),
      };
      if (!values.account && !linksLocked) {
        errors.account = {
          type: "validate",
          message: "Choose a company",
        };
      }
      if (Object.keys(errors).length > 0) return { values: {}, errors };
      return result;
    },
    [linksLocked],
  );

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    clearErrors,
    control,
    formState: { errors, isSubmitting },
  } = useForm<DealFormValues>({
    resolver,
    reValidateMode: "onBlur",
    defaultValues: base,
  });
  const isLoading = requesting || isSubmitting;

  useEffect(() => {
    onBusyChange(isLoading);
    return () => onBusyChange(false);
  }, [isLoading, onBusyChange]);

  const account = useWatch({ control, name: "account" });
  const contact = useWatch({ control, name: "contact" });
  const amount = useWatch({ control, name: "amount" });
  const currency = useWatch({ control, name: "currency" });
  const billingInterval = useWatch({ control, name: "billingInterval" });
  const vatMode = useWatch({ control, name: "vatMode" });
  const tags = useWatch({ control, name: "tags" });
  const owner = useWatch({ control, name: "owner" });

  // One owner is chosen once the person's details have loaded (create only).
  useEffect(() => {
    if (!editing && myself && owner === null) setValue("owner", myself);
  }, [editing, myself, owner, setValue]);

  const value: DealValueState = { amount, currency, billingInterval, vatMode };
  const patchValue = useCallback(
    (patch: Partial<DealValueState>) => {
      for (const [key, next] of Object.entries(patch)) {
        setValue(key as keyof DealValueState, next as never, {
          shouldDirty: true,
        });
        clearErrors(key as keyof DealValueState);
      }
    },
    [setValue, clearErrors],
  );

  // The catalog link and its fill rules. Picking fills the value fields through `patchValue`.
  const catalogLink = useDealCatalogLink({
    initial: deal?.catalogItem ?? null,
    value,
    patchValue,
  });

  const [moreOpen, setMoreOpen] = useState(base.tags.length > 0);
  const moreHasError = Boolean(errors.tags || errors.owner);

  function close() {
    if (isLoading) return;
    onClose();
  }

  async function onSubmit(values: DealFormValues) {
    if (submitting.current) return;
    submitting.current = true;
    setFormError(null);
    setCatalogError(null);
    try {
      if (deal) {
        const request = toUpdateRequest(
          values,
          base,
          linksLocked,
          catalogLink.request,
        );
        if (Object.keys(request).length === 0) {
          onClose();
          return;
        }
        await updateDeal({ id: deal.id, body: request }).unwrap();
        toast.success("Deal updated");
        onClose();
      } else {
        const created = await createDeal(
          toCreateRequest(values, me?.user.id, catalogLink.request),
        ).unwrap();
        toast.success(`${created.title} added`);
        onClose();
        onCreated?.(created);
      }
    } catch (err) {
      const catalogMessage = isApiError(err)
        ? (err.fieldErrors?.serviceId ?? err.fieldErrors?.packageId)
        : undefined;
      if (catalogMessage) {
        setCatalogError(catalogMessage.join(". "));
        return;
      }
      applyApiError<DealFormValues>(err, {
        setError,
        setFormError,
        fieldMap: {
          accountId: "account",
          primaryContactId: "contact",
          ownerId: "owner",
          tagIds: "tags",
          tagNames: "tags",
        },
        fields: API_FIELDS,
      });
    } finally {
      submitting.current = false;
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(onSubmit)(e)}
      noValidate
      aria-busy={isLoading}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 overflow-y-auto px-6 pb-6">
        <div className="flex flex-col gap-4">
          <div aria-live="polite">
            {formError ? (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}
          </div>

          <Field data-invalid={errors.title ? true : undefined}>
            <FieldLabel htmlFor="deal-title">
              Title
              <span aria-hidden="true" className="text-destructive">
                *
              </span>
            </FieldLabel>
            <Input
              id="deal-title"
              autoComplete="off"
              aria-required="true"
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={errors.title ? "deal-title-error" : undefined}
              {...register("title")}
            />
            {errors.title ? (
              <FieldError id="deal-title-error" role="alert">
                {errors.title.message}
              </FieldError>
            ) : null}
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={errors.account ? true : undefined}>
              <FieldLabel htmlFor="deal-account">
                Company
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </FieldLabel>
              {linksLocked ? (
                <Input
                  id="deal-account"
                  value={NO_COMPANY_ACCESS}
                  disabled
                  readOnly
                />
              ) : (
                <AccountSelect
                  id="deal-account"
                  value={account}
                  disabled={isLoading}
                  invalid={Boolean(errors.account)}
                  describedBy={errors.account ? "deal-account-error" : undefined}
                  onChange={(next) => {
                    if (next?.id !== account?.id) {
                      // The contact belongs to a company, so a new company clears it.
                      setValue("contact", null, { shouldDirty: true });
                    }
                    setValue("account", next, {
                      shouldDirty: true,
                      shouldValidate: Boolean(errors.account),
                    });
                  }}
                />
              )}
              {errors.account ? (
                <FieldError id="deal-account-error" role="alert">
                  {errors.account.message}
                </FieldError>
              ) : null}
            </Field>
            {canViewContacts || linksLocked ? (
              <Field data-invalid={errors.contact ? true : undefined}>
                <FieldLabel htmlFor="deal-contact">Contact</FieldLabel>
                {linksLocked ? (
                  <Input
                    id="deal-contact"
                    value={
                      deal?.contactHidden
                        ? NO_CONTACT_ACCESS
                        : (contact?.name ?? "No contact")
                    }
                    disabled
                    readOnly
                  />
                ) : (
                  <DealContactSelect
                    id="deal-contact"
                    accountId={account?.id ?? null}
                    value={contact}
                    placeholder={
                      deal?.contactHidden &&
                      account?.id === base.account?.id
                        ? NO_CONTACT_ACCESS
                        : undefined
                    }
                    disabled={isLoading}
                    invalid={Boolean(errors.contact)}
                    describedBy={
                      errors.contact ? "deal-contact-error" : undefined
                    }
                    onChange={(next) =>
                      setValue("contact", next, { shouldDirty: true })
                    }
                  />
                )}
                {errors.contact ? (
                  <FieldError id="deal-contact-error" role="alert">
                    {errors.contact.message}
                  </FieldError>
                ) : null}
              </Field>
            ) : null}
          </div>

          <CatalogItemPicker
            id="deal-catalog-item"
            link={catalogLink}
            billingInterval={billingInterval}
            error={catalogError ?? undefined}
            disabled={isLoading || priceLocked}
          />

          {deal?.valueFromQuotation ? (
            <p className="text-sm text-muted-foreground">
              The price, currency, VAT and billing period come from the accepted
              quotation and cannot be changed here. From quotation{" "}
              {deal.valueFromQuotation.number} v{deal.valueFromQuotation.version}.
            </p>
          ) : null}
          <DealValueFields
            idPrefix="deal"
            value={value}
            errors={{
              amount: errors.amount?.message,
              currency: errors.currency?.message,
              billingInterval: errors.billingInterval?.message,
            }}
            disabled={isLoading || priceLocked}
            keepCurrency={deal?.currency}
            onChange={catalogLink.onValueChange}
          />

          <Field data-invalid={errors.expectedCloseDate ? true : undefined}>
            <FieldLabel htmlFor="deal-expectedCloseDate">
              Expected close date
            </FieldLabel>
            <Controller
              control={control}
              name="expectedCloseDate"
              render={({ field }) => (
                <DatePicker
                  id="deal-expectedCloseDate"
                  label="Expected close date"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  ref={field.ref}
                  invalid={Boolean(errors.expectedCloseDate)}
                  describedBy={
                    errors.expectedCloseDate ? "deal-date-error" : undefined
                  }
                  className="sm:w-48"
                />
              )}
            />
            {errors.expectedCloseDate ? (
              <FieldError id="deal-date-error" role="alert">
                {errors.expectedCloseDate.message}
              </FieldError>
            ) : null}
          </Field>

          <Collapsible
            open={moreOpen || moreHasError}
            onOpenChange={setMoreOpen}
          >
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
              <div className="flex flex-col gap-4 pt-3">
                <Field data-invalid={errors.tags ? true : undefined}>
                  <FieldLabel htmlFor="deal-tags">Tags</FieldLabel>
                  <TagPicker
                    id="deal-tags"
                    value={tags}
                    invalid={Boolean(errors.tags)}
                    describedBy={errors.tags ? "deal-tags-error" : undefined}
                    max={DEAL_TAGS_MAX}
                    noun="deal"
                    onChange={(next) =>
                      setValue("tags", next, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                  />
                  {errors.tags ? (
                    <FieldError id="deal-tags-error" role="alert">
                      {errors.tags.message}
                    </FieldError>
                  ) : null}
                </Field>
                {canChooseOwner ? (
                  <Field data-invalid={errors.owner ? true : undefined}>
                    <FieldLabel htmlFor="deal-owner">Assign to</FieldLabel>
                    <OwnerSelect
                      id="deal-owner"
                      modules={["DEALS"]}
                      value={owner}
                      invalid={Boolean(errors.owner)}
                      describedBy={
                        errors.owner ? "deal-owner-error" : undefined
                      }
                      onChange={(next) =>
                        setValue("owner", next ?? myself, { shouldDirty: true })
                      }
                    />
                    {errors.owner ? (
                      <FieldError id="deal-owner-error" role="alert">
                        {errors.owner.message}
                      </FieldError>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Starts as you. Choose someone else to hand the deal
                        over.
                      </p>
                    )}
                  </Field>
                ) : null}
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </div>
      <SheetFooter className="flex-row justify-end border-t">
        <Button
          type="button"
          variant="secondary"
          onClick={close}
          disabled={isLoading}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={
            isLoading || currencyNotReady(value) || !currencyOptions.data
          }
        >
          {isLoading ? "Saving…" : editing ? "Save changes" : "Add deal"}
        </Button>
      </SheetFooter>
    </form>
  );
}

/**
 * Right-side sheet for add (no `dealId`) and edit. It stays mounted and is driven by `open`, so
 * it animates in and out. The form is keyed by `session` and starts fresh each time. Keep `dealId`
 * set until `onExited` so the content does not change during the exit. `defaultAccount` presets
 * the company of a new deal (the company page).
 */
export function DealFormSheet({
  open,
  session,
  openedAt,
  dealId,
  defaultAccount,
  onClose,
  onExited,
  onCreated,
}: {
  open: boolean;
  session: number;
  /** When the sheet was opened; edit waits for data fetched after this moment. */
  openedAt: number;
  dealId?: string;
  defaultAccount?: AccountOption;
  onClose: () => void;
  onExited: () => void;
  onCreated?: (deal: DealDetail) => void;
}) {
  const [busy, setBusy] = useState(false);
  const { currentData, isFetching, isError, fulfilledTimeStamp } =
    useGetDealQuery(dealId ?? "", {
      skip: !dealId || !open,
      refetchOnMountOrArgChange: true,
    });
  // Edit starts on fresh data, then latches: a later refetch or failure never blanks,
  // remounts or resets the open form.
  const sessionKey = `${session}-${dealId ?? "new"}`;
  const [latched, setLatched] = useState<{
    key: string;
    deal: DealDetail;
  } | null>(null);
  if (
    dealId &&
    latched?.key !== sessionKey &&
    currentData &&
    currentData.id === dealId &&
    fulfilledTimeStamp !== undefined &&
    fulfilledTimeStamp >= openedAt
  ) {
    setLatched({ key: sessionKey, deal: currentData });
  }
  const editDeal = latched?.key === sessionKey ? latched.deal : undefined;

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
        initialFocus={() => document.getElementById("deal-title")}
      >
        <SheetHeader>
          <SheetTitle>{dealId ? "Edit deal" : "Add deal"}</SheetTitle>
          <SheetDescription>
            {dealId
              ? "The stage and the assigned person are changed from the deal page and the list."
              : "A title and a company are needed. The deal starts in the first stage."}
          </SheetDescription>
        </SheetHeader>
        {dealId && !editDeal ? (
          isError && !isFetching ? (
            <div className="px-6">
              <Alert variant="destructive">
                <AlertDescription>
                  This deal could not be loaded. Close and try again.
                </AlertDescription>
              </Alert>
            </div>
          ) : (
            <div
              aria-busy="true"
              aria-label="Loading deal"
              className="flex flex-col gap-3 px-6"
            >
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          )
        ) : (
          <DealForm
            key={sessionKey}
            deal={editDeal}
            defaultAccount={defaultAccount}
            onClose={onClose}
            onCreated={onCreated}
            onBusyChange={setBusy}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
