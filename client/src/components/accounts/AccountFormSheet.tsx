"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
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
import { Skeleton } from "@/components/ui/skeleton";
import { AccountSelect } from "@/components/accounts/AccountSelect";
import {
  DuplicateWarning,
  type DuplicateWarningData,
} from "@/components/common/DuplicateWarning";
import { CountrySelect } from "@/components/common/CountrySelect";
import { PhoneInput } from "@/components/common/PhoneInput";
import { OptionSelect } from "@/components/common/OptionSelect";
import {
  sameTagValues,
  TagPicker,
  toTagRequest,
  type TagPickerValue,
} from "@/components/common/TagPicker";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  useCheckAccountDuplicatesQuery,
  useCreateAccountMutation,
  useGetAccountQuery,
  useUpdateAccountMutation,
} from "@/store/api/accountsApi";
import {
  ACCOUNT_INDUSTRIES,
  ACCOUNT_NAME_MAX_LENGTH,
  ACCOUNT_SIZES,
  ACCOUNT_TAGS_MAX,
} from "@/lib/constants";
import { DEFAULT_COUNTRY_CODE } from "@/lib/countries";
import { applyApiError } from "@/lib/form-errors";
import { isValidPhone, preloadPhoneLib, toE164 } from "@/lib/phone";
import type {
  AccountDetail,
  AccountDuplicates,
  AccountOption,
  CheckAccountDuplicatesParams,
  CreateAccountRequest,
  DuplicateReason,
  UpdateAccountRequest,
} from "@/types";

const NONE = "none";

const REASON_LABEL: Record<DuplicateReason, string> = {
  NAME: "Same name",
  DOMAIN: "Same domain",
  TRN: "Same TRN",
};

function toWarning(
  duplicates: AccountDuplicates | undefined,
): DuplicateWarningData | undefined {
  if (!duplicates) return undefined;
  return {
    hiddenCount: duplicates.hiddenCount,
    matches: duplicates.matches.map((m) => ({
      id: m.id,
      name: m.name,
      detail: m.domain,
      archived: m.archived,
      owner: m.owner,
      reasons: m.reasons.map((r) => REASON_LABEL[r]),
    })),
  };
}

function phoneChanged(
  phone: string,
  initial: string | null | undefined,
): boolean {
  const digits = (value: string) => value.replace(/\D/g, "");
  return digits(phone) !== "" && digits(phone) !== digits(initial ?? "");
}

/** Fields inside the "More details" section. */
const MORE_FIELDS = [
  "tradeLicenseNumber",
  "parent",
  "addressLine1",
  "addressLine2",
  "city",
  "region",
  "postalCode",
  "country",
] as const;

function hasMoreDetails(account: AccountDetail | undefined): boolean {
  if (!account) return false;
  return Boolean(
    account.tradeLicenseNumber ||
    account.addressLine1 ||
    account.addressLine2 ||
    account.city ||
    account.region ||
    account.postalCode ||
    (account.country &&
      account.country.toUpperCase() !== DEFAULT_COUNTRY_CODE) ||
    account.parent ||
    account.parentHidden,
  );
}

/** Focus a field by id once the closed section has had time to show. */
function focusFieldSoon(key: string) {
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() =>
      document.getElementById(`account-${key}`)?.focus(),
    ),
  );
}

const optionalText = (max: number, label: string) =>
  z.string().trim().max(max, `${label} must be ${max} characters or fewer`);

const accountSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter the company name")
    .max(
      ACCOUNT_NAME_MAX_LENGTH,
      `Name must be ${ACCOUNT_NAME_MAX_LENGTH} characters or fewer`,
    ),
  website: optionalText(255, "Website"),
  industry: z.string(),
  size: z.string(),
  /** Checked with google-libphonenumber in the form resolver. */
  phone: z.string(),
  trn: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || /^\d{15}$/.test(v.replace(/[\s-]/g, "")),
      "TRN must be 15 digits",
    ),
  tradeLicenseNumber: optionalText(50, "Trade licence number"),
  addressLine1: optionalText(200, "Address line 1"),
  addressLine2: optionalText(200, "Address line 2"),
  city: optionalText(80, "City"),
  region: optionalText(80, "Emirate or state"),
  postalCode: optionalText(20, "Postal code"),
  country: z.string(),
  parent: z.custom<AccountOption | null>(),
  tags: z
    .array(z.custom<TagPickerValue>())
    .max(ACCOUNT_TAGS_MAX, `Up to ${ACCOUNT_TAGS_MAX} tags`),
});

type AccountFormValues = z.infer<typeof accountSchema>;

const baseResolver = zodResolver(accountSchema);

const EMPTY: AccountFormValues = {
  name: "",
  website: "",
  industry: NONE,
  size: NONE,
  phone: "",
  trn: "",
  tradeLicenseNumber: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  region: "",
  postalCode: "",
  country: DEFAULT_COUNTRY_CODE,
  parent: null,
  tags: [],
};

const API_FIELDS = [
  "name",
  "website",
  "industry",
  "size",
  "phone",
  "trn",
  "tradeLicenseNumber",
  "addressLine1",
  "addressLine2",
  "city",
  "region",
  "postalCode",
  "country",
  "parentAccountId",
  "tagIds",
  "tagNames",
] as const;

const INDUSTRY_ITEMS = [
  { value: NONE, label: "Not set" },
  ...ACCOUNT_INDUSTRIES.map((i) => ({ value: i.value, label: i.label })),
];
const SIZE_ITEMS = [
  { value: NONE, label: "Not set" },
  ...ACCOUNT_SIZES.map((s) => ({ value: s, label: `${s} employees` })),
];

function toFormValues(account: AccountDetail): AccountFormValues {
  return {
    name: account.name,
    website: account.website ?? "",
    industry: account.industry ?? NONE,
    size: account.size ?? NONE,
    phone: account.phone ?? "",
    trn: account.trn ?? "",
    tradeLicenseNumber: account.tradeLicenseNumber ?? "",
    addressLine1: account.addressLine1 ?? "",
    addressLine2: account.addressLine2 ?? "",
    city: account.city ?? "",
    region: account.region ?? "",
    postalCode: account.postalCode ?? "",
    country: (account.country ?? DEFAULT_COUNTRY_CODE).toUpperCase(),
    parent: account.parent
      ? { id: account.parent.id, name: account.parent.name, domain: null }
      : null,
    tags: account.tags.map((t) => ({ id: t.id, name: t.name, color: t.color })),
  };
}

const PLAIN_TEXT_FIELDS = [
  "website",
  "phone",
  "trn",
  "tradeLicenseNumber",
  "addressLine1",
  "addressLine2",
  "city",
  "region",
  "postalCode",
] as const;

const textOrNull = (value: string): string | null =>
  value.trim() === "" ? null : value.trim();


/** Create omits empty optional fields. */
function toCreateRequest(v: AccountFormValues): CreateAccountRequest {
  const text = (value: string): string | undefined =>
    textOrNull(value) ?? undefined;
  const request: CreateAccountRequest = {
    name: v.name.trim(),
    website: text(v.website),
    industry: v.industry === NONE ? undefined : v.industry,
    size: v.size === NONE ? undefined : v.size,
    phone: text(v.phone),
    trn: text(v.trn),
    tradeLicenseNumber: text(v.tradeLicenseNumber),
    addressLine1: text(v.addressLine1),
    addressLine2: text(v.addressLine2),
    city: text(v.city),
    region: text(v.region),
    postalCode: text(v.postalCode),
    country: v.country || DEFAULT_COUNTRY_CODE,
    parentAccountId: v.parent?.id,
  };
  if (v.tags.length > 0) Object.assign(request, toTagRequest(v.tags));
  return request;
}

/**
 * Edit sends only what the user changed against the values the form opened with. A cleared
 * field sends `null`. A parent outside the user's scope is never sent unless a new one is picked.
 */
function toUpdateRequest(
  v: AccountFormValues,
  base: AccountFormValues,
): UpdateAccountRequest {
  const request: Record<string, unknown> = {};
  if (v.name.trim() !== base.name.trim()) request.name = v.name.trim();
  for (const key of PLAIN_TEXT_FIELDS) {
    // Phone is compared by digits so the library's formatting never counts as a change.
    const norm = (value: string) =>
      key === "phone" ? value.replace(/\D/g, "") : value.trim();
    if (norm(v[key]) !== norm(base[key])) request[key] = textOrNull(v[key]);
  }
  if (v.industry !== base.industry)
    request.industry = v.industry === NONE ? null : v.industry;
  if (v.size !== base.size) request.size = v.size === NONE ? null : v.size;
  if (v.country !== base.country)
    request.country = v.country || DEFAULT_COUNTRY_CODE;
  if ((v.parent?.id ?? null) !== (base.parent?.id ?? null)) {
    request.parentAccountId = v.parent?.id ?? null;
  }
  if (!sameTagValues(v.tags, base.tags))
    Object.assign(request, toTagRequest(v.tags));
  return request as UpdateAccountRequest;
}

function AccountForm({
  account,
  onClose,
  onBusyChange,
}: {
  account?: AccountDetail;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const router = useRouter();
  const editing = Boolean(account);
  const [createAccount, { isLoading: creating }] = useCreateAccountMutation();
  const [updateAccount, { isLoading: updating }] = useUpdateAccountMutation();
  const requesting = creating || updating;
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  // What the form opened with; a background refetch of the account never changes it.
  const [base] = useState<AccountFormValues>(() =>
    account ? toFormValues(account) : EMPTY,
  );
  const initialPhone = base.phone;
  const resolver: Resolver<AccountFormValues> = useMemo(
    () => async (values, context, options) => {
      const result = await baseResolver(values, context, options);
      if (
        phoneChanged(values.phone, initialPhone) &&
        (await isValidPhone(values.phone)) === false
      ) {
        const errors = {
          ...("errors" in result ? result.errors : {}),
          phone: { type: "validate", message: "Enter a valid phone number" },
        } as FieldErrors<AccountFormValues>;
        return { values: {}, errors };
      }
      return result;
    },
    [initialPhone],
  );
  const [moreOpen, setMoreOpen] = useState(() => hasMoreDetails(account));

  useEffect(() => {
    preloadPhoneLib();
  }, []);

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    trigger,
    getFieldState,
    control,
    formState: { errors, isSubmitting },
  } = useForm<AccountFormValues>({
    resolver,
    reValidateMode: "onBlur",
    defaultValues: base,
  });
  // Busy from the first click: validation and the phone library run before the request starts.
  const isLoading = requesting || isSubmitting;

  useEffect(() => {
    onBusyChange(isLoading);
    return () => onBusyChange(false);
  }, [isLoading, onBusyChange]);

  const industry = useWatch({ control, name: "industry" });
  const size = useWatch({ control, name: "size" });
  const parent = useWatch({ control, name: "parent" });
  const country = useWatch({ control, name: "country" });
  const tags = useWatch({ control, name: "tags" });
  const name = useWatch({ control, name: "name" });
  const website = useWatch({ control, name: "website" });
  const trn = useWatch({ control, name: "trn" });

  const dName = useDebouncedValue(name.trim(), 300);
  const dWebsite = useDebouncedValue(website.trim(), 300);
  const dTrn = useDebouncedValue(trn.replace(/[\s-]/g, ""), 300);
  const dupQuery: CheckAccountDuplicatesParams = {
    name: dName.length >= 2 ? dName : undefined,
    website: dWebsite.length >= 2 ? dWebsite : undefined,
    trn: dTrn.length >= 2 ? dTrn : undefined,
    excludeId: account?.id,
  };
  const hasDupInput = Boolean(
    dupQuery.name || dupQuery.website || dupQuery.trn,
  );
  const { data: duplicates, isError: dupError } =
    useCheckAccountDuplicatesQuery(dupQuery, { skip: !hasDupInput });
  // Only while there is live input and the last check worked; stale results never linger.
  const liveDupInput =
    name.trim().length >= 2 ||
    website.trim().length >= 2 ||
    trn.replace(/[\s-]/g, "").length >= 2;
  const showDuplicates = liveDupInput && hasDupInput && !dupError;

  function close() {
    if (isLoading) return;
    onClose();
  }

  /** Opens "More details" and focuses the first field with an error inside it. */
  const revealMoreError = useCallback(
    (firstOutside: boolean) => {
      const key = MORE_FIELDS.find((k) => getFieldState(k).error);
      if (!key) return;
      flushSync(() => setMoreOpen(true));
      if (!firstOutside) focusFieldSoon(key);
    },
    [getFieldState],
  );

  async function onSubmit(values: AccountFormValues) {
    if (submitting.current) return;
    submitting.current = true;
    setFormError(null);
    try {
      if (account) {
        const request = toUpdateRequest(values, base);
        if (Object.keys(request).length === 0) {
          onClose();
          return;
        }
        if (typeof request.phone === "string") {
          // E.164 when the library is available; otherwise the server decides.
          request.phone = (await toE164(request.phone)) ?? request.phone;
        }
        await updateAccount({ id: account.id, ...request }).unwrap();
        toast.success("Company updated");
        onClose();
      } else {
        let phone = values.phone.trim();
        if (phone) phone = (await toE164(phone)) ?? phone;
        const created = await createAccount(
          toCreateRequest({ ...values, phone }),
        ).unwrap();
        toast.success(`${created.name} created`);
        onClose();
        router.push(`/companies/${created.id}`);
      }
    } catch (err) {
      applyApiError<AccountFormValues>(err, {
        setError,
        setFormError,
        fieldMap: { parentAccountId: "parent", tagIds: "tags", tagNames: "tags" },
        fields: API_FIELDS,
        fieldFor: (e) => {
          const text = e.message.toLowerCase();
          if (e.status === 409 && text.includes("domain")) return "website";
          if (text.includes("parent compan")) return "parentAccountId";
          return null;
        },
      });
      const outside = (
        Object.keys(accountSchema.shape) as (keyof AccountFormValues)[]
      ).some(
        (k) =>
          !(MORE_FIELDS as readonly string[]).includes(k) &&
          getFieldState(k).error,
      );
      revealMoreError(outside);
    } finally {
      submitting.current = false;
    }
  }

  function onInvalid(fieldErrors: Record<string, unknown>) {
    const outside = Object.keys(fieldErrors).some(
      (k) => !(MORE_FIELDS as readonly string[]).includes(k),
    );
    revealMoreError(outside);
  }

  const textField = (
    key: keyof Pick<
      AccountFormValues,
      | "website"
      | "phone"
      | "trn"
      | "tradeLicenseNumber"
      | "addressLine1"
      | "addressLine2"
      | "city"
      | "region"
      | "postalCode"
    >,
    label: string,
    options: {
      type?: string;
      autoComplete?: string;
      inputMode?: "numeric" | "tel" | "url";
      hint?: string;
    } = {},
  ) => {
    const error = errors[key];
    const hintId = options.hint && !error ? `account-${key}-hint` : undefined;
    const errorId = error ? `account-${key}-error` : undefined;
    return (
      <Field data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor={`account-${key}`}>{label}</FieldLabel>
        <Input
          id={`account-${key}`}
          type={options.type}
          inputMode={options.inputMode}
          autoComplete={options.autoComplete ?? "off"}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId ?? hintId}
          {...register(key)}
        />
        {options.hint && !error ? (
          <p id={hintId} className="text-xs text-muted-foreground">
            {options.hint}
          </p>
        ) : null}
        {error ? (
          <FieldError id={errorId} role="alert">
            {error.message}
          </FieldError>
        ) : null}
      </Field>
    );
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(onSubmit, onInvalid)(e)}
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

          <Field data-invalid={errors.name ? true : undefined}>
            <FieldLabel htmlFor="account-name">
              Name
              <span aria-hidden="true" className="text-destructive">
                *
              </span>
            </FieldLabel>
            <Input
              id="account-name"
              autoComplete="off"
              aria-required="true"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "account-name-error" : undefined}
              {...register("name")}
            />
            {errors.name ? (
              <FieldError id="account-name-error" role="alert">
                {errors.name.message}
              </FieldError>
            ) : null}
          </Field>
          <DuplicateWarning
            duplicates={showDuplicates ? toWarning(duplicates) : undefined}
            hrefFor={(id) => `/companies/${id}`}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            {textField("website", "Website", { inputMode: "url" })}
            <Field data-invalid={errors.phone ? true : undefined}>
              <FieldLabel htmlFor="account-phone">Phone</FieldLabel>
              <Controller
                control={control}
                name="phone"
                render={({ field }) => (
                  <PhoneInput
                    id="account-phone"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={() => {
                      field.onBlur();
                      void trigger("phone");
                    }}
                    inputRef={field.ref}
                    invalid={Boolean(errors.phone)}
                    describedBy={
                      errors.phone ? "account-phone-error" : undefined
                    }
                  />
                )}
              />
              {errors.phone ? (
                <FieldError id="account-phone-error" role="alert">
                  {errors.phone.message}
                </FieldError>
              ) : null}
            </Field>
            <Field>
              <FieldLabel htmlFor="account-industry">Industry</FieldLabel>
              <OptionSelect
                id="account-industry"
                value={industry}
                options={INDUSTRY_ITEMS}
                onChange={(next) =>
                  setValue("industry", next, { shouldDirty: true })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="account-size">Size</FieldLabel>
              <OptionSelect
                id="account-size"
                value={size}
                options={SIZE_ITEMS}
                onChange={(next) =>
                  setValue("size", next, { shouldDirty: true })
                }
              />
            </Field>
            {textField("trn", "TRN", {
              inputMode: "numeric",
              hint: "15 digits",
            })}
            <Field data-invalid={errors.tags ? true : undefined}>
              <FieldLabel htmlFor="account-tags">Tags</FieldLabel>
              <TagPicker
                id="account-tags"
                value={tags}
                invalid={Boolean(errors.tags)}
                describedBy={errors.tags ? "account-tags-error" : undefined}
                onChange={(next) =>
                  setValue("tags", next, {
                    shouldValidate: true,
                    shouldDirty: true,
                  })
                }
              />
              {errors.tags ? (
                <FieldError id="account-tags-error" role="alert">
                  {errors.tags.message}
                </FieldError>
              ) : null}
            </Field>
          </div>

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
            <CollapsibleContent
              keepMounted
              className="overflow-hidden data-closed:hidden"
            >
              <div className="grid gap-4 pt-3 sm:grid-cols-2">
                {textField("tradeLicenseNumber", "Trade licence number")}
                <Field data-invalid={errors.parent ? true : undefined}>
                  <FieldLabel htmlFor="account-parent">
                    Parent company
                  </FieldLabel>
                  <AccountSelect
                    id="account-parent"
                    value={parent ?? null}
                    excludeId={account?.id}
                    invalid={Boolean(errors.parent)}
                    describedBy={
                      errors.parent ? "account-parent-error" : undefined
                    }
                    onChange={(next) =>
                      setValue("parent", next, { shouldDirty: true })
                    }
                  />
                  {errors.parent ? (
                    <FieldError id="account-parent-error" role="alert">
                      {errors.parent.message}
                    </FieldError>
                  ) : null}
                  {account?.parentHidden ? (
                    <p className="text-xs text-muted-foreground">
                      The current parent is outside your scope. Choosing one
                      here replaces it.
                    </p>
                  ) : null}
                </Field>
                {textField("addressLine1", "Address line 1", {
                  autoComplete: "address-line1",
                })}
                {textField("addressLine2", "Address line 2", {
                  autoComplete: "address-line2",
                })}
                {textField("city", "City")}
                {textField("region", "Emirate or state")}
                {textField("postalCode", "Postal code")}
                <Field data-invalid={errors.country ? true : undefined}>
                  <FieldLabel htmlFor="account-country">Country</FieldLabel>
                  <CountrySelect
                    id="account-country"
                    value={country}
                    onChange={(next) =>
                      setValue("country", next, { shouldDirty: true })
                    }
                  />
                  {errors.country ? (
                    <FieldError role="alert">
                      {errors.country.message}
                    </FieldError>
                  ) : null}
                </Field>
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
        <Button type="submit" disabled={isLoading}>
          {isLoading ? "Saving…" : editing ? "Save changes" : "Create company"}
        </Button>
      </SheetFooter>
    </form>
  );
}

/**
 * Right-side sheet for create (no `accountId`) and edit. It stays mounted and is driven by
 * `open`, so it animates in and out. The form is keyed by `session` and starts fresh each time.
 * Keep `accountId` set until `onExited` so the content does not change during the exit.
 */
export function AccountFormSheet({
  open,
  session,
  openedAt,
  accountId,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  /** When the sheet was opened; edit waits for data fetched after this moment. */
  openedAt: number;
  accountId?: string;
  onClose: () => void;
  onExited: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const { currentData, isFetching, isError, fulfilledTimeStamp } =
    useGetAccountQuery(accountId ?? "", {
      skip: !accountId || !open,
      refetchOnMountOrArgChange: true,
    });
  // Edit starts on fresh data, then latches: a later refetch or failure never blanks,
  // remounts or resets the open form.
  const sessionKey = `${session}-${accountId ?? "new"}`;
  const [latched, setLatched] = useState<{
    key: string;
    account: AccountDetail;
  } | null>(null);
  if (
    accountId &&
    latched?.key !== sessionKey &&
    currentData &&
    currentData.id === accountId &&
    fulfilledTimeStamp !== undefined &&
    fulfilledTimeStamp >= openedAt
  ) {
    setLatched({ key: sessionKey, account: currentData });
  }
  const editAccount = latched?.key === sessionKey ? latched.account : undefined;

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
        initialFocus={
          accountId ? true : () => document.getElementById("account-name")
        }
      >
        <SheetHeader>
          <SheetTitle>{accountId ? "Edit company" : "New company"}</SheetTitle>
          <SheetDescription>
            {accountId
              ? "Only the name is required. Assignment and status are managed separately."
              : "Only the name is required. The company is assigned to you."}
          </SheetDescription>
        </SheetHeader>
        {accountId && !editAccount ? (
          isError && !isFetching ? (
            <div className="px-6">
              <Alert variant="destructive">
                <AlertDescription>
                  This company could not be loaded. Close and try again.
                </AlertDescription>
              </Alert>
            </div>
          ) : (
            <div
              aria-busy="true"
              aria-label="Loading company"
              className="flex flex-col gap-3 px-6"
            >
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          )
        ) : (
          <AccountForm
            key={sessionKey}
            account={editAccount}
            onClose={onClose}
            onBusyChange={setBusy}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
