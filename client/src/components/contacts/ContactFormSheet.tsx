"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { PhoneInput } from "@/components/common/PhoneInput";
import {
  sameTagValues,
  TagPicker,
  toTagRequest,
  type TagPickerValue,
} from "@/components/common/TagPicker";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { usePermission } from "@/hooks/usePermission";
import {
  useCheckContactDuplicatesQuery,
  useCreateContactMutation,
  useGetContactQuery,
  useListContactsQuery,
  useUpdateContactMutation,
} from "@/store/api/contactsApi";
import {
  CONTACT_JOB_TITLE_MAX_LENGTH,
  CONTACT_NAME_PART_MAX_LENGTH,
  CONTACT_TAGS_MAX,
} from "@/lib/constants";
import { applyApiError } from "@/lib/form-errors";
import { isValidPhone, preloadPhoneLib, toE164 } from "@/lib/phone";
import type {
  AccountOption,
  CheckContactDuplicatesParams,
  ContactDetail,
  ContactDuplicateReason,
  ContactDuplicates,
  CreateContactRequest,
  UpdateContactRequest,
} from "@/types";

function phoneChanged(
  phone: string,
  initial: string | null | undefined,
): boolean {
  const digits = (value: string) => value.replace(/\D/g, "");
  return digits(phone) !== "" && digits(phone) !== digits(initial ?? "");
}

/** Fields inside the "More details" section. */
const MORE_FIELDS = ["tags"] as const;

/** Focus a field by id once the closed section has had time to show. */
function focusFieldSoon(key: string) {
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() =>
      document.getElementById(`contact-${key}`)?.focus(),
    ),
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const contactSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, "Enter the first name")
    .max(
      CONTACT_NAME_PART_MAX_LENGTH,
      `First name must be ${CONTACT_NAME_PART_MAX_LENGTH} characters or fewer`,
    ),
  lastName: z
    .string()
    .trim()
    .max(
      CONTACT_NAME_PART_MAX_LENGTH,
      `Last name must be ${CONTACT_NAME_PART_MAX_LENGTH} characters or fewer`,
    ),
  email: z
    .string()
    .trim()
    .max(254, "Email must be 254 characters or fewer")
    .refine((v) => v === "" || EMAIL_RE.test(v), "Enter a valid email address"),
  /** Checked with google-libphonenumber in the form resolver. */
  phone: z.string(),
  jobTitle: z
    .string()
    .trim()
    .max(
      CONTACT_JOB_TITLE_MAX_LENGTH,
      `Job title must be ${CONTACT_JOB_TITLE_MAX_LENGTH} characters or fewer`,
    ),
  account: z.custom<AccountOption | null>(),
  isPrimary: z.boolean(),
  isBillingContact: z.boolean(),
  isDocumentsContact: z.boolean(),
  tags: z
    .array(z.custom<TagPickerValue>())
    .max(CONTACT_TAGS_MAX, `Up to ${CONTACT_TAGS_MAX} tags`),
});

type ContactFormValues = z.infer<typeof contactSchema>;

const baseResolver = zodResolver(contactSchema);

const EMPTY: ContactFormValues = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  jobTitle: "",
  account: null,
  isPrimary: false,
  isBillingContact: false,
  isDocumentsContact: false,
  tags: [],
};

const API_FIELDS = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "jobTitle",
  "accountId",
  "isPrimary",
  "isBillingContact",
  "isDocumentsContact",
  "tagIds",
  "tagNames",
] as const;

function toFormValues(contact: ContactDetail): ContactFormValues {
  return {
    firstName: contact.firstName,
    lastName: contact.lastName ?? "",
    email: contact.email ?? "",
    phone: contact.phone ?? "",
    jobTitle: contact.jobTitle ?? "",
    account: contact.account
      ? { id: contact.account.id, name: contact.account.name, domain: null }
      : null,
    isPrimary: contact.isPrimary,
    isBillingContact: contact.isBillingContact,
    isDocumentsContact: contact.isDocumentsContact,
    tags: contact.tags.map((t) => ({ id: t.id, name: t.name, color: t.color })),
  };
}

const textOrNull = (value: string): string | null =>
  value.trim() === "" ? null : value.trim();


/** Create omits empty optional fields and roles without a company. */
function toCreateRequest(v: ContactFormValues): CreateContactRequest {
  const text = (value: string): string | undefined =>
    textOrNull(value) ?? undefined;
  const request: CreateContactRequest = {
    firstName: v.firstName.trim(),
    lastName: text(v.lastName),
    jobTitle: text(v.jobTitle),
    email: text(v.email),
    phone: text(v.phone),
  };
  if (v.account) {
    request.accountId = v.account.id;
    if (v.isPrimary) request.isPrimary = true;
    if (v.isBillingContact) request.isBillingContact = true;
    if (v.isDocumentsContact) request.isDocumentsContact = true;
  }
  if (v.tags.length > 0) Object.assign(request, toTagRequest(v.tags));
  return request;
}

/**
 * Edit sends only what the user changed against the values the form opened with. A cleared
 * field sends `null`. A company outside the user's scope is never sent unless a new one is
 * picked. A request that changes the company always sends both roles as they appear in the form,
 * because the server resets roles on a move. Without a company change a role is sent only when
 * the user changed it (a `true` makes the server recheck the company link).
 */
function toUpdateRequest(
  v: ContactFormValues,
  base: ContactFormValues,
): UpdateContactRequest {
  const request: UpdateContactRequest = {};
  if (v.firstName.trim() !== base.firstName.trim())
    request.firstName = v.firstName.trim();
  if (v.lastName.trim() !== base.lastName.trim())
    request.lastName = textOrNull(v.lastName);
  if (v.jobTitle.trim() !== base.jobTitle.trim())
    request.jobTitle = textOrNull(v.jobTitle);
  if (v.email.trim() !== base.email.trim())
    request.email = textOrNull(v.email);
  // Phone is compared by digits so the library's formatting never counts as a change.
  const digits = (value: string) => value.replace(/\D/g, "");
  if (digits(v.phone) !== digits(base.phone)) request.phone = textOrNull(v.phone);

  const accountChanged = (v.account?.id ?? null) !== (base.account?.id ?? null);
  if (accountChanged) {
    request.accountId = v.account?.id ?? null;
    request.isPrimary = v.account ? v.isPrimary : false;
    request.isBillingContact = v.account ? v.isBillingContact : false;
    request.isDocumentsContact = v.account ? v.isDocumentsContact : false;
  } else {
    if (v.isPrimary !== base.isPrimary) request.isPrimary = v.isPrimary;
    if (v.isBillingContact !== base.isBillingContact)
      request.isBillingContact = v.isBillingContact;
    if (v.isDocumentsContact !== base.isDocumentsContact)
      request.isDocumentsContact = v.isDocumentsContact;
  }
  if (!sameTagValues(v.tags, base.tags))
    Object.assign(request, toTagRequest(v.tags));
  return request;
}

const REASON_LABEL: Record<ContactDuplicateReason, string> = {
  EMAIL: "Same email",
  PHONE: "Same phone",
  NAME: "Same name at this company",
};

function toWarning(
  duplicates: ContactDuplicates | undefined,
): DuplicateWarningData | undefined {
  if (!duplicates) return undefined;
  return {
    hiddenCount: duplicates.hiddenCount,
    matches: duplicates.matches.map((m) => ({
      id: m.id,
      name: m.name,
      detail: m.account?.name ?? null,
      archived: m.archived,
      owner: m.owner,
      reasons: m.reasons.map((r) => REASON_LABEL[r]),
    })),
  };
}

function RoleCheckbox({
  id,
  label,
  checked,
  disabled,
  describedBy,
  invalid,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  describedBy?: string;
  invalid: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <Label htmlFor={id} className="w-fit gap-2">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        aria-describedby={describedBy}
        aria-invalid={invalid ? true : undefined}
        onCheckedChange={(next) => onChange(next === true)}
      />
      {label}
    </Label>
  );
}

function ContactForm({
  contact,
  defaultAccount,
  canViewAccounts,
  onClose,
  onCreated,
  onBusyChange,
}: {
  contact?: ContactDetail;
  defaultAccount?: AccountOption;
  canViewAccounts: boolean;
  onClose: () => void;
  onCreated?: (contact: ContactDetail) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const editing = Boolean(contact);
  const [createContact, { isLoading: creating }] = useCreateContactMutation();
  const [updateContact, { isLoading: updating }] = useUpdateContactMutation();
  const requesting = creating || updating;
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  // What the form opened with; a background refetch of the contact never changes it.
  const [base] = useState<ContactFormValues>(() =>
    contact
      ? toFormValues(contact)
      : { ...EMPTY, account: canViewAccounts ? (defaultAccount ?? null) : null },
  );
  const initialPhone = base.phone;
  const resolver: Resolver<ContactFormValues> = useMemo(
    () => async (values, context, options) => {
      const result = await baseResolver(values, context, options);
      if (
        phoneChanged(values.phone, initialPhone) &&
        (await isValidPhone(values.phone)) === false
      ) {
        const errors = {
          ...("errors" in result ? result.errors : {}),
          phone: { type: "validate", message: "Enter a valid phone number" },
        } as FieldErrors<ContactFormValues>;
        return { values: {}, errors };
      }
      return result;
    },
    [initialPhone],
  );
  const [moreOpen, setMoreOpen] = useState(() =>
    Boolean(contact && contact.tags.length > 0),
  );

  useEffect(() => {
    preloadPhoneLib();
  }, []);

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    setValue,
    trigger,
    getFieldState,
    control,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormValues>({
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

  const account = useWatch({ control, name: "account" });
  const isPrimary = useWatch({ control, name: "isPrimary" });
  const isBillingContact = useWatch({ control, name: "isBillingContact" });
  const isDocumentsContact = useWatch({ control, name: "isDocumentsContact" });
  const tags = useWatch({ control, name: "tags" });
  const firstName = useWatch({ control, name: "firstName" });
  const lastName = useWatch({ control, name: "lastName" });
  const email = useWatch({ control, name: "email" });
  const phone = useWatch({ control, name: "phone" });

  // Duplicate check: one key for what is typed now, debounced; results show only while the
  // debounced key matches the live one, so nothing stale is shown.
  const accountId = canViewAccounts ? (account?.id ?? null) : null;
  const liveKey = useMemo(() => {
    const dup: CheckContactDuplicatesParams = {};
    const e = email.trim();
    if (EMAIL_RE.test(e)) dup.email = e;
    if (phone.replace(/\D/g, "").length >= 8) dup.phone = phone;
    const f = firstName.trim();
    if (f.length >= 2 && accountId) {
      dup.firstName = f;
      dup.accountId = accountId;
      if (lastName.trim()) dup.lastName = lastName.trim();
    }
    if (!dup.email && !dup.phone && !dup.firstName) return "";
    if (contact) dup.excludeId = contact.id;
    return JSON.stringify(dup);
  }, [email, phone, firstName, lastName, accountId, contact]);
  const debouncedKey = useDebouncedValue(liveKey, 300);
  const dupParams = useMemo<CheckContactDuplicatesParams | undefined>(
    () =>
      debouncedKey
        ? (JSON.parse(debouncedKey) as CheckContactDuplicatesParams)
        : undefined,
    [debouncedKey],
  );
  const { currentData: duplicates, isError: dupError } =
    useCheckContactDuplicatesQuery(dupParams ?? {}, { skip: !dupParams });
  const showDuplicates =
    liveKey !== "" && liveKey === debouncedKey && !dupError;

  // Hint when ticking Primary would replace the company's current primary.
  const { currentData: primaryList } = useListContactsQuery(
    { accountIds: account?.id, roles: "PRIMARY", limit: 1 },
    { skip: !(isPrimary && account && canViewAccounts) },
  );
  const replaced =
    isPrimary && account && primaryList?.items[0]
      ? primaryList.items[0].id !== contact?.id
        ? primaryList.items[0]
        : null
      : null;

  // Company and role state.
  const companyHidden = Boolean(contact?.accountHidden) && account === null;
  const noCompany = account === null && !companyHidden;
  const sameAsOpened = (account?.id ?? null) === (base.account?.id ?? null);
  const companyArchived =
    sameAsOpened && Boolean(contact?.account?.archived);
  const rolesLocked = noCompany;
  // A hidden or archived company can only lose roles, never gain them.
  const removeOnly = companyHidden || companyArchived;
  const rolesCleared =
    editing &&
    !sameAsOpened &&
    (base.isPrimary || base.isBillingContact || base.isDocumentsContact) &&
    !isPrimary &&
    !isBillingContact &&
    !isDocumentsContact;

  function close() {
    if (isLoading) return;
    onClose();
  }

  function onAccountChange(next: AccountOption | null) {
    setValue("account", next, { shouldDirty: true });
    clearErrors([
      "account",
      "isPrimary",
      "isBillingContact",
      "isDocumentsContact",
    ]);
    // Changing the company unticks both roles; going back to the opened company restores them.
    const back = (next?.id ?? null) === (base.account?.id ?? null);
    setValue("isPrimary", back ? base.isPrimary : false, { shouldDirty: true });
    setValue("isBillingContact", back ? base.isBillingContact : false, {
      shouldDirty: true,
    });
    setValue("isDocumentsContact", back ? base.isDocumentsContact : false, {
      shouldDirty: true,
    });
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

  async function onSubmit(values: ContactFormValues) {
    if (submitting.current) return;
    submitting.current = true;
    setFormError(null);
    try {
      if (contact) {
        const request = toUpdateRequest(values, base);
        if (Object.keys(request).length === 0) {
          onClose();
          return;
        }
        if (typeof request.phone === "string") {
          // E.164 when the library is available; otherwise the server decides.
          request.phone = (await toE164(request.phone)) ?? request.phone;
        }
        await updateContact({ id: contact.id, ...request }).unwrap();
        toast.success("Contact updated");
        onClose();
      } else {
        let phoneValue = values.phone.trim();
        if (phoneValue) phoneValue = (await toE164(phoneValue)) ?? phoneValue;
        const created = await createContact(
          toCreateRequest({ ...values, phone: phoneValue }),
        ).unwrap();
        toast.success(`${created.name} created`);
        onClose();
        onCreated?.(created);
      }
    } catch (err) {
      applyApiError<ContactFormValues>(err, {
        setError,
        setFormError,
        fieldMap: { accountId: "account", tagIds: "tags", tagNames: "tags" },
        fields: API_FIELDS,
        fieldFor: (e) => {
          if (e.status !== 409) return null;
          const text = e.message.toLowerCase();
          if (text.includes("email")) return "email";
          if (text.includes("primary contact")) return "isPrimary";
          return null;
        },
      });
      const outside = (
        Object.keys(contactSchema.shape) as (keyof ContactFormValues)[]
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
    key: "firstName" | "lastName" | "email" | "jobTitle",
    label: string,
    options: {
      required?: boolean;
      type?: string;
      autoComplete?: string;
      inputMode?: "email";
    } = {},
  ) => {
    const error = errors[key];
    const errorId = error ? `contact-${key}-error` : undefined;
    return (
      <Field data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor={`contact-${key}`}>
          {label}
          {options.required ? (
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          ) : null}
        </FieldLabel>
        <Input
          id={`contact-${key}`}
          type={options.type}
          inputMode={options.inputMode}
          autoComplete={options.autoComplete ?? "off"}
          aria-required={options.required ? "true" : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          {...register(key)}
        />
        {error ? (
          <FieldError id={errorId} role="alert">
            {error.message}
          </FieldError>
        ) : null}
      </Field>
    );
  };

  const roleHint: ReactNode = noCompany
    ? "Choose a company first"
    : companyHidden
      ? "This company is outside your scope, so roles can only be removed."
      : companyArchived
        ? "This company is archived, so roles can only be removed."
        : null;
  const roleError =
    errors.isPrimary ?? errors.isBillingContact ?? errors.isDocumentsContact;
  const roleHintId = roleHint ? "contact-roles-hint" : undefined;
  const roleErrorId = roleError ? "contact-roles-error" : undefined;
  const roleDescribedBy =
    [roleHintId, roleErrorId].filter(Boolean).join(" ") || undefined;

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

          <div className="grid gap-4 sm:grid-cols-2">
            {textField("firstName", "First name", {
              required: true,
              autoComplete: "given-name",
            })}
            {textField("lastName", "Last name", {
              autoComplete: "family-name",
            })}
            {textField("email", "Email", {
              type: "email",
              inputMode: "email",
              autoComplete: "email",
            })}
            <Field data-invalid={errors.phone ? true : undefined}>
              <FieldLabel htmlFor="contact-phone">Phone</FieldLabel>
              <Controller
                control={control}
                name="phone"
                render={({ field }) => (
                  <PhoneInput
                    id="contact-phone"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={() => {
                      field.onBlur();
                      void trigger("phone");
                    }}
                    inputRef={field.ref}
                    invalid={Boolean(errors.phone)}
                    describedBy={
                      errors.phone ? "contact-phone-error" : undefined
                    }
                  />
                )}
              />
              {errors.phone ? (
                <FieldError id="contact-phone-error" role="alert">
                  {errors.phone.message}
                </FieldError>
              ) : null}
            </Field>
            {canViewAccounts ? (
              <Field data-invalid={errors.account ? true : undefined}>
                <FieldLabel htmlFor="contact-account">Company</FieldLabel>
                <AccountSelect
                  id="contact-account"
                  value={account ?? null}
                  invalid={Boolean(errors.account)}
                  describedBy={
                    errors.account ? "contact-account-error" : undefined
                  }
                  onChange={onAccountChange}
                />
                {errors.account ? (
                  <FieldError id="contact-account-error" role="alert">
                    {errors.account.message}
                  </FieldError>
                ) : null}
                {contact?.accountHidden && account === null ? (
                  <p className="text-xs text-muted-foreground">
                    This contact&apos;s company is outside your scope. Choosing
                    one here replaces it.
                  </p>
                ) : null}
              </Field>
            ) : null}
            {textField("jobTitle", "Job title", {
              autoComplete: "organization-title",
            })}
          </div>

          <DuplicateWarning
            duplicates={showDuplicates ? toWarning(duplicates) : undefined}
            hrefFor={(id) => `/contacts/${id}`}
            noun="contact"
            nounPlural="contacts"
          />

          {canViewAccounts ? (
            <fieldset
              className="flex min-w-0 flex-col gap-2"
              aria-describedby={roleDescribedBy}
            >
              <legend className="sr-only">Roles</legend>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                <RoleCheckbox
                  id="contact-isPrimary"
                  label="Primary contact"
                  checked={isPrimary}
                  disabled={
                    rolesLocked || (removeOnly && !isPrimary && !base.isPrimary)
                  }
                  describedBy={roleDescribedBy}
                  invalid={Boolean(errors.isPrimary)}
                  onChange={(next) => {
                    setValue("isPrimary", next, { shouldDirty: true });
                    clearErrors(["isPrimary", "account"]);
                  }}
                />
                <RoleCheckbox
                  id="contact-isBillingContact"
                  label="Billing contact"
                  checked={isBillingContact}
                  disabled={
                    rolesLocked ||
                    (removeOnly && !isBillingContact && !base.isBillingContact)
                  }
                  describedBy={roleDescribedBy}
                  invalid={Boolean(errors.isBillingContact)}
                  onChange={(next) => {
                    setValue("isBillingContact", next, { shouldDirty: true });
                    clearErrors(["isBillingContact", "account"]);
                  }}
                />
                <RoleCheckbox
                  id="contact-isDocumentsContact"
                  label="Sends documents"
                  checked={isDocumentsContact}
                  disabled={
                    rolesLocked ||
                    (removeOnly &&
                      !isDocumentsContact &&
                      !base.isDocumentsContact)
                  }
                  describedBy={roleDescribedBy}
                  invalid={Boolean(errors.isDocumentsContact)}
                  onChange={(next) => {
                    setValue("isDocumentsContact", next, { shouldDirty: true });
                    clearErrors(["isDocumentsContact", "account"]);
                  }}
                />
              </div>
              {roleHint ? (
                <p
                  id="contact-roles-hint"
                  className="text-xs text-muted-foreground"
                >
                  {roleHint}
                </p>
              ) : null}
              {rolesCleared ? (
                <p role="status" className="text-xs text-muted-foreground">
                  Changing the company clears the roles. Tick them again to keep
                  them.
                </p>
              ) : null}
              {replaced ? (
                <p role="status" className="text-xs text-muted-foreground">
                  Replaces {replaced.name} as the primary contact.
                </p>
              ) : null}
              {isBillingContact && email.trim() === "" ? (
                <p role="status" className="text-xs text-muted-foreground">
                  Without an email, this person won&apos;t get payment
                  reminders.
                </p>
              ) : null}
              {isDocumentsContact ? (
                <p role="status" className="text-xs text-muted-foreground">
                  Asked for documents for service work.
                  {email.trim() === "" ? " Without an email, this person can't be asked." : ""}{" "}
                  When nobody is marked, the main contact is asked.
                </p>
              ) : null}
              {roleError ? (
                <FieldError id="contact-roles-error" role="alert">
                  {roleError.message}
                </FieldError>
              ) : null}
            </fieldset>
          ) : null}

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
                <Field data-invalid={errors.tags ? true : undefined}>
                  <FieldLabel htmlFor="contact-tags">Tags</FieldLabel>
                  <TagPicker
                    id="contact-tags"
                    value={tags}
                    invalid={Boolean(errors.tags)}
                    describedBy={errors.tags ? "contact-tags-error" : undefined}
                    max={CONTACT_TAGS_MAX}
                    noun="contact"
                    onChange={(next) =>
                      setValue("tags", next, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                  />
                  {errors.tags ? (
                    <FieldError id="contact-tags-error" role="alert">
                      {errors.tags.message}
                    </FieldError>
                  ) : null}
                </Field>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </div>
      <SheetFooter className="flex-row justify-end">
        <Button
          type="button"
          variant="secondary"
          onClick={close}
          disabled={isLoading}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading}>
          {isLoading ? "Saving…" : editing ? "Save changes" : "Create contact"}
        </Button>
      </SheetFooter>
    </form>
  );
}

/**
 * Right-side sheet for create (no `contactId`) and edit. It stays mounted and is driven by
 * `open`, so it animates in and out. The form is keyed by `session` and starts fresh each time.
 * Keep `contactId` set until `onExited` so the content does not change during the exit.
 * `onCreated` runs after a successful create (the list opens the new contact); without it the
 * sheet only closes with a toast, as on the company page.
 */
export function ContactFormSheet({
  open,
  session,
  openedAt,
  contactId,
  defaultAccount,
  onClose,
  onExited,
  onCreated,
}: {
  open: boolean;
  session: number;
  /** When the sheet was opened; edit waits for data fetched after this moment. */
  openedAt: number;
  contactId?: string;
  /** Company filled in on create (the company page's Add contact). */
  defaultAccount?: AccountOption;
  onClose: () => void;
  onExited: () => void;
  onCreated?: (contact: ContactDetail) => void;
}) {
  const [busy, setBusy] = useState(false);
  const canViewAccounts = usePermission("ACCOUNTS", "view");
  const { currentData, isFetching, isError, fulfilledTimeStamp } =
    useGetContactQuery(contactId ?? "", {
      skip: !contactId || !open,
      refetchOnMountOrArgChange: true,
    });
  // Edit starts on fresh data, then latches: a later refetch or failure never blanks,
  // remounts or resets the open form.
  const sessionKey = `${session}-${contactId ?? "new"}`;
  const [latched, setLatched] = useState<{
    key: string;
    contact: ContactDetail;
  } | null>(null);
  if (
    contactId &&
    latched?.key !== sessionKey &&
    currentData &&
    currentData.id === contactId &&
    fulfilledTimeStamp !== undefined &&
    fulfilledTimeStamp >= openedAt
  ) {
    setLatched({ key: sessionKey, contact: currentData });
  }
  const editContact = latched?.key === sessionKey ? latched.contact : undefined;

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
          contactId ? true : () => document.getElementById("contact-firstName")
        }
      >
        <SheetHeader>
          <SheetTitle>{contactId ? "Edit contact" : "New contact"}</SheetTitle>
          <SheetDescription>
            {contactId
              ? "Only the first name is required. Assignment is managed separately."
              : "Only the first name is required. Assignment is set automatically."}
          </SheetDescription>
        </SheetHeader>
        {contactId && !editContact ? (
          isError && !isFetching ? (
            <div className="px-6">
              <Alert variant="destructive">
                <AlertDescription>
                  This contact could not be loaded. Close and try again.
                </AlertDescription>
              </Alert>
            </div>
          ) : (
            <div
              aria-busy="true"
              aria-label="Loading contact"
              className="flex flex-col gap-3 px-6"
            >
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          )
        ) : (
          <ContactForm
            key={sessionKey}
            contact={editContact}
            defaultAccount={defaultAccount}
            canViewAccounts={canViewAccounts}
            onClose={onClose}
            onCreated={onCreated}
            onBusyChange={setBusy}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
