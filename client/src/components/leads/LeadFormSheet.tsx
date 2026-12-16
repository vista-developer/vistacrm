"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  DuplicateWarning,
  type DuplicateWarningData,
} from "@/components/common/DuplicateWarning";
import { OwnerSelect } from "@/components/common/OwnerSelect";
import { PhoneInput } from "@/components/common/PhoneInput";
import {
  sameTagValues,
  TagPicker,
  toTagRequest,
  type TagPickerValue,
} from "@/components/common/TagPicker";
import { LeadSourceSelect } from "@/components/leads/LeadSourceSelect";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  ACCOUNT_NAME_MAX_LENGTH,
  CONTACT_JOB_TITLE_MAX_LENGTH,
  LEAD_NAME_MAX_LENGTH,
  LEAD_REQUIREMENT_MAX_LENGTH,
  LEAD_TAGS_MAX,
} from "@/lib/constants";
import { applyApiError } from "@/lib/form-errors";
import { LEAD_STATUS_LABEL } from "@/lib/leads";
import { can } from "@/lib/permissions";
import { isValidPhone, preloadPhoneLib, toE164 } from "@/lib/phone";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListLeadSourceOptionsQuery } from "@/store/api/leadSourcesApi";
import {
  useCheckLeadDuplicatesQuery,
  useCreateLeadMutation,
  useGetLeadQuery,
  useUpdateLeadMutation,
} from "@/store/api/leadsApi";
import type {
  AssigneeOption,
  CheckLeadDuplicatesParams,
  CreateLeadRequest,
  LeadDetail,
  LeadDuplicateReason,
  LeadDuplicates,
  UpdateLeadRequest,
} from "@/types";

/** Form fields the page can ask to focus (for "Add missing details"). */
export type LeadFormField =
  | "name"
  | "phone"
  | "email"
  | "companyName"
  | "jobTitle"
  | "sourceId"
  | "requirement";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const digits = (value: string) => value.replace(/\D/g, "");

const leadSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter the name")
    .max(
      LEAD_NAME_MAX_LENGTH,
      `Name must be ${LEAD_NAME_MAX_LENGTH} characters or fewer`,
    ),
  phone: z.string(),
  email: z
    .string()
    .trim()
    .max(254, "Email must be 254 characters or fewer")
    .refine((v) => v === "" || EMAIL_RE.test(v), "Enter a valid email address"),
  companyName: z
    .string()
    .trim()
    .max(
      ACCOUNT_NAME_MAX_LENGTH,
      `Company must be ${ACCOUNT_NAME_MAX_LENGTH} characters or fewer`,
    ),
  jobTitle: z
    .string()
    .trim()
    .max(
      CONTACT_JOB_TITLE_MAX_LENGTH,
      `Job title must be ${CONTACT_JOB_TITLE_MAX_LENGTH} characters or fewer`,
    ),
  sourceId: z.string().min(1, "Choose a source"),
  requirement: z
    .string()
    .max(
      LEAD_REQUIREMENT_MAX_LENGTH,
      `Keep this to ${LEAD_REQUIREMENT_MAX_LENGTH} characters or fewer`,
    ),
  tags: z
    .array(z.custom<TagPickerValue>())
    .max(LEAD_TAGS_MAX, `Up to ${LEAD_TAGS_MAX} tags`),
  owner: z.custom<AssigneeOption | null>(),
});

type LeadFormValues = z.infer<typeof leadSchema>;

const baseResolver = zodResolver(leadSchema);

const EMPTY: LeadFormValues = {
  name: "",
  phone: "",
  email: "",
  companyName: "",
  jobTitle: "",
  sourceId: "",
  requirement: "",
  tags: [],
  owner: null,
};

const API_FIELDS = [
  "name",
  "sourceId",
  "email",
  "phone",
  "companyName",
  "jobTitle",
  "requirement",
  "ownerId",
  "tagIds",
  "tagNames",
] as const;

function toFormValues(lead: LeadDetail): LeadFormValues {
  return {
    name: lead.name,
    phone: lead.phone ?? "",
    email: lead.email ?? "",
    companyName: lead.companyName ?? "",
    jobTitle: lead.jobTitle ?? "",
    sourceId: lead.source?.id ?? "",
    requirement: lead.requirement ?? "",
    tags: lead.tags.map((t) => ({ id: t.id, name: t.name, color: t.color })),
    owner: null,
  };
}

const textOrNull = (value: string): string | null =>
  value.trim() === "" ? null : value.trim();

function toCreateRequest(
  v: LeadFormValues,
  myId: string | undefined,
): CreateLeadRequest {
  const text = (value: string): string | undefined =>
    textOrNull(value) ?? undefined;
  const request: CreateLeadRequest = {
    name: v.name.trim(),
    sourceId: v.sourceId,
    phone: text(v.phone),
    email: text(v.email),
    companyName: text(v.companyName),
    jobTitle: text(v.jobTitle),
    requirement: text(v.requirement),
  };
  if (v.owner && v.owner.id !== myId) request.ownerId = v.owner.id;
  if (v.tags.length > 0) Object.assign(request, toTagRequest(v.tags));
  return request;
}

/** Edit sends only what the user changed. A cleared optional field sends `null`. */
function toUpdateRequest(
  v: LeadFormValues,
  base: LeadFormValues,
): UpdateLeadRequest {
  const request: UpdateLeadRequest = {};
  if (v.name.trim() !== base.name.trim()) request.name = v.name.trim();
  if (v.sourceId !== base.sourceId) request.sourceId = v.sourceId;
  if (v.email.trim() !== base.email.trim()) request.email = textOrNull(v.email);
  if (digits(v.phone) !== digits(base.phone))
    request.phone = textOrNull(v.phone);
  if (v.companyName.trim() !== base.companyName.trim())
    request.companyName = textOrNull(v.companyName);
  if (v.jobTitle.trim() !== base.jobTitle.trim())
    request.jobTitle = textOrNull(v.jobTitle);
  if (v.requirement.trim() !== base.requirement.trim())
    request.requirement = textOrNull(v.requirement);
  if (!sameTagValues(v.tags, base.tags))
    Object.assign(request, toTagRequest(v.tags));
  return request;
}

const REASON_LABEL: Record<LeadDuplicateReason, string> = {
  EMAIL: "Same email",
  PHONE: "Same phone",
  COMPANY_NAME: "Same company name",
  DOMAIN: "Same domain",
};
const TYPE_LABEL = {
  LEAD: "Lead",
  CONTACT: "Contact",
  ACCOUNT: "Company",
} as const;
const TYPE_HREF = {
  LEAD: "/leads",
  CONTACT: "/contacts",
  ACCOUNT: "/companies",
} as const;

function toWarning(
  duplicates: LeadDuplicates | undefined,
): DuplicateWarningData | undefined {
  if (!duplicates) return undefined;
  return {
    hiddenCount: duplicates.hiddenCount,
    matches: duplicates.matches.map((m) => ({
      id: m.id,
      name: m.name,
      typeLabel: TYPE_LABEL[m.entity],
      href: `${TYPE_HREF[m.entity]}/${m.id}`,
      detail:
        [m.detail, m.leadStatus ? LEAD_STATUS_LABEL[m.leadStatus] : null]
          .filter(Boolean)
          .join(" · ") || null,
      archived: m.archived,
      owner: m.owner,
      reasons: m.reasons.map((r) => REASON_LABEL[r]),
    })),
  };
}

function LeadForm({
  lead,
  onClose,
  onCreated,
  onBusyChange,
}: {
  lead?: LeadDetail;
  onClose: () => void;
  onCreated?: (lead: LeadDetail) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const editing = Boolean(lead);
  const { data: me } = useGetMeQuery();
  const [createLead, { isLoading: creating }] = useCreateLeadMutation();
  const [updateLead, { isLoading: updating }] = useUpdateLeadMutation();
  const requesting = creating || updating;
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);

  const canChooseOwner =
    !editing &&
    can(me, "LEADS", "assign") &&
    (me?.isSuperAdmin || me?.permissions.LEADS?.scope !== "OWN");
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

  // What the form opened with; a background refetch of the lead never changes it.
  const [base] = useState<LeadFormValues>(() =>
    lead ? toFormValues(lead) : { ...EMPTY, owner: myself },
  );
  const initialPhone = base.phone;
  const initialEmail = base.email;

  const resolver: Resolver<LeadFormValues> = useMemo(
    () => async (values, context, options) => {
      const result = await baseResolver(values, context, options);
      const errors: FieldErrors<LeadFormValues> = {
        ...("errors" in result ? result.errors : {}),
      };
      const phoneEdited =
        digits(values.phone) !== "" &&
        digits(values.phone) !== digits(initialPhone);
      if (phoneEdited && (await isValidPhone(values.phone)) === false) {
        errors.phone = {
          type: "validate",
          message: "Enter a valid phone number",
        };
      }
      // A phone or an email is needed. Editing checks it only if one of them was touched, so an
      // unusable value from an automatic lead never blocks other edits.
      const touched =
        !editing ||
        digits(values.phone) !== digits(initialPhone) ||
        values.email.trim() !== initialEmail.trim();
      if (
        touched &&
        digits(values.phone) === "" &&
        values.email.trim() === "" &&
        !errors.phone
      ) {
        errors.phone = {
          type: "validate",
          message: "Enter a phone number or an email",
        };
      }
      if (Object.keys(errors).length > 0) return { values: {}, errors };
      return result;
    },
    [editing, initialEmail, initialPhone],
  );

  useEffect(() => {
    preloadPhoneLib();
  }, []);

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    trigger,
    control,
    formState: { errors, isSubmitting },
  } = useForm<LeadFormValues>({
    resolver,
    reValidateMode: "onBlur",
    defaultValues: base,
  });
  const isLoading = requesting || isSubmitting;

  useEffect(() => {
    onBusyChange(isLoading);
    return () => onBusyChange(false);
  }, [isLoading, onBusyChange]);

  const sourceId = useWatch({ control, name: "sourceId" });
  const tags = useWatch({ control, name: "tags" });
  const owner = useWatch({ control, name: "owner" });
  const email = useWatch({ control, name: "email" });
  const phone = useWatch({ control, name: "phone" });
  const companyName = useWatch({ control, name: "companyName" });

  // One owner is chosen once the person's details have loaded (create only).
  useEffect(() => {
    if (!editing && myself && owner === null) setValue("owner", myself);
  }, [editing, myself, owner, setValue]);

  const sources = useListLeadSourceOptionsQuery();
  const noSources =
    sources.isSuccess &&
    !sources.data.items.some((s) => s.isActive) &&
    !(lead?.source && sourceId === lead.source.id);

  // Duplicate check: one key for what is typed now, debounced; results show only while the
  // debounced key matches the live one, so nothing stale is shown.
  const liveKey = useMemo(() => {
    const dup: CheckLeadDuplicatesParams = {};
    const e = email.trim();
    if (EMAIL_RE.test(e)) dup.email = e;
    if (phone.replace(/\D/g, "").length >= 8) dup.phone = phone;
    const c = companyName.trim();
    if (c.length >= 2) dup.companyName = c;
    if (!dup.email && !dup.phone && !dup.companyName) return "";
    if (lead) dup.excludeId = lead.id;
    return JSON.stringify(dup);
  }, [email, phone, companyName, lead]);
  const debouncedKey = useDebouncedValue(liveKey, 300);
  const dupParams = useMemo<CheckLeadDuplicatesParams | undefined>(
    () =>
      debouncedKey
        ? (JSON.parse(debouncedKey) as CheckLeadDuplicatesParams)
        : undefined,
    [debouncedKey],
  );
  const { currentData: duplicates, isError: dupError } =
    useCheckLeadDuplicatesQuery(dupParams ?? {}, { skip: !dupParams });
  const showDuplicates =
    liveKey !== "" && liveKey === debouncedKey && !dupError;

  function close() {
    if (isLoading) return;
    onClose();
  }

  async function onSubmit(values: LeadFormValues) {
    if (submitting.current) return;
    submitting.current = true;
    setFormError(null);
    try {
      if (lead) {
        const request = toUpdateRequest(values, base);
        if (Object.keys(request).length === 0) {
          onClose();
          return;
        }
        if (typeof request.phone === "string") {
          request.phone = (await toE164(request.phone)) ?? request.phone;
        }
        await updateLead({ id: lead.id, body: request }).unwrap();
        toast.success("Lead updated");
        onClose();
      } else {
        let phoneValue = values.phone.trim();
        if (phoneValue) phoneValue = (await toE164(phoneValue)) ?? phoneValue;
        const created = await createLead(
          toCreateRequest({ ...values, phone: phoneValue }, me?.user.id),
        ).unwrap();
        toast.success(`${created.name} added`);
        onClose();
        onCreated?.(created);
      }
    } catch (err) {
      applyApiError<LeadFormValues>(err, {
        setError,
        setFormError,
        fieldMap: { ownerId: "owner", tagIds: "tags", tagNames: "tags" },
        fields: API_FIELDS,
      });
    } finally {
      submitting.current = false;
    }
  }

  const textField = (
    key: "name" | "email" | "companyName" | "jobTitle",
    label: string,
    options: {
      required?: boolean;
      type?: string;
      autoComplete?: string;
      inputMode?: "email";
    } = {},
  ) => {
    const error = errors[key];
    const errorId = error ? `lead-${key}-error` : undefined;
    return (
      <Field data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor={`lead-${key}`}>
          {label}
          {options.required ? (
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          ) : null}
        </FieldLabel>
        <Input
          id={`lead-${key}`}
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {textField("name", "Name", {
                required: true,
                autoComplete: "name",
              })}
            </div>
            <Field data-invalid={errors.phone ? true : undefined}>
              <FieldLabel htmlFor="lead-phone">Phone</FieldLabel>
              <Controller
                control={control}
                name="phone"
                render={({ field }) => (
                  <PhoneInput
                    id="lead-phone"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={() => {
                      field.onBlur();
                      void trigger("phone");
                    }}
                    inputRef={field.ref}
                    invalid={Boolean(errors.phone)}
                    describedBy={errors.phone ? "lead-phone-error" : undefined}
                  />
                )}
              />
              {errors.phone ? (
                <FieldError id="lead-phone-error" role="alert">
                  {errors.phone.message}
                </FieldError>
              ) : null}
            </Field>
            {textField("email", "Email", {
              type: "email",
              inputMode: "email",
              autoComplete: "email",
            })}
            {textField("companyName", "Company", {
              autoComplete: "organization",
            })}
            {textField("jobTitle", "Job title", {
              autoComplete: "organization-title",
            })}
            <div className="sm:col-span-2">
              <Field
                data-invalid={errors.sourceId || noSources ? true : undefined}
              >
                <FieldLabel htmlFor="lead-sourceId">
                  Source
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </FieldLabel>
                <LeadSourceSelect
                  id="lead-sourceId"
                  value={sourceId}
                  current={lead?.source ?? null}
                  invalid={Boolean(errors.sourceId)}
                  describedBy={
                    errors.sourceId ? "lead-sourceId-error" : undefined
                  }
                  onChange={(next) =>
                    setValue("sourceId", next, {
                      shouldDirty: true,
                      shouldValidate: true,
                    })
                  }
                />
                {errors.sourceId ? (
                  <FieldError id="lead-sourceId-error" role="alert">
                    {errors.sourceId.message}
                  </FieldError>
                ) : null}
              </Field>
            </div>
          </div>

          <DuplicateWarning
            duplicates={showDuplicates ? toWarning(duplicates) : undefined}
            hrefFor={(id) => `/leads/${id}`}
            title="Similar records already exist"
            hiddenText={(n) =>
              `${n} more matching ${n === 1 ? "record is" : "records are"} assigned to people outside your scope.`
            }
          />

          <Field data-invalid={errors.requirement ? true : undefined}>
            <FieldLabel htmlFor="lead-requirement">What they need</FieldLabel>
            <Textarea
              id="lead-requirement"
              rows={4}
              maxLength={LEAD_REQUIREMENT_MAX_LENGTH}
              aria-invalid={errors.requirement ? true : undefined}
              aria-describedby={
                errors.requirement ? "lead-requirement-error" : undefined
              }
              {...register("requirement")}
            />
            {errors.requirement ? (
              <FieldError id="lead-requirement-error" role="alert">
                {errors.requirement.message}
              </FieldError>
            ) : null}
          </Field>

          <Field data-invalid={errors.tags ? true : undefined}>
            <FieldLabel htmlFor="lead-tags">Tags</FieldLabel>
            <TagPicker
              id="lead-tags"
              value={tags}
              invalid={Boolean(errors.tags)}
              describedBy={errors.tags ? "lead-tags-error" : undefined}
              max={LEAD_TAGS_MAX}
              noun="lead"
              onChange={(next) =>
                setValue("tags", next, {
                  shouldValidate: true,
                  shouldDirty: true,
                })
              }
            />
            {errors.tags ? (
              <FieldError id="lead-tags-error" role="alert">
                {errors.tags.message}
              </FieldError>
            ) : null}
          </Field>

          {canChooseOwner ? (
            <Field data-invalid={errors.owner ? true : undefined}>
              <FieldLabel htmlFor="lead-owner">Assign to</FieldLabel>
              <OwnerSelect
                id="lead-owner"
                modules={["LEADS"]}
                value={owner}
                invalid={Boolean(errors.owner)}
                describedBy={errors.owner ? "lead-owner-error" : undefined}
                onChange={(next) =>
                  setValue("owner", next ?? myself, { shouldDirty: true })
                }
              />
              {errors.owner ? (
                <FieldError id="lead-owner-error" role="alert">
                  {errors.owner.message}
                </FieldError>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Starts as you. Choose someone else to hand the lead over.
                </p>
              )}
            </Field>
          ) : null}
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
        <Button type="submit" disabled={isLoading || noSources}>
          {isLoading ? "Saving…" : editing ? "Save changes" : "Add lead"}
        </Button>
      </SheetFooter>
    </form>
  );
}

/**
 * Right-side sheet for add (no `leadId`) and edit. It stays mounted and is driven by `open`, so
 * it animates in and out. The form is keyed by `session` and starts fresh each time. Keep `leadId`
 * set until `onExited` so the content does not change during the exit. `focusField` is the input
 * that gets focus when the sheet opens (the detail page's "Add missing details").
 */
export function LeadFormSheet({
  open,
  session,
  openedAt,
  leadId,
  focusField,
  onClose,
  onExited,
  onCreated,
}: {
  open: boolean;
  session: number;
  /** When the sheet was opened; edit waits for data fetched after this moment. */
  openedAt: number;
  leadId?: string;
  focusField?: LeadFormField;
  onClose: () => void;
  onExited: () => void;
  onCreated?: (lead: LeadDetail) => void;
}) {
  const [busy, setBusy] = useState(false);
  const { currentData, isFetching, isError, fulfilledTimeStamp } =
    useGetLeadQuery(leadId ?? "", {
      skip: !leadId || !open,
      refetchOnMountOrArgChange: true,
    });
  // Edit starts on fresh data, then latches: a later refetch or failure never blanks,
  // remounts or resets the open form.
  const sessionKey = `${session}-${leadId ?? "new"}`;
  const [latched, setLatched] = useState<{
    key: string;
    lead: LeadDetail;
  } | null>(null);
  if (
    leadId &&
    latched?.key !== sessionKey &&
    currentData &&
    currentData.id === leadId &&
    fulfilledTimeStamp !== undefined &&
    fulfilledTimeStamp >= openedAt
  ) {
    setLatched({ key: sessionKey, lead: currentData });
  }
  const editLead = latched?.key === sessionKey ? latched.lead : undefined;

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
        initialFocus={() =>
          document.getElementById(`lead-${focusField ?? "name"}`)
        }
      >
        <SheetHeader>
          <SheetTitle>{leadId ? "Edit lead" : "Add lead"}</SheetTitle>
          <SheetDescription>
            {leadId
              ? "Status and assignment are changed from the lead page and the list."
              : "A name, a source, and a phone or an email are needed."}
          </SheetDescription>
        </SheetHeader>
        {leadId && !editLead ? (
          isError && !isFetching ? (
            <div className="px-6">
              <Alert variant="destructive">
                <AlertDescription>
                  This lead could not be loaded. Close and try again.
                </AlertDescription>
              </Alert>
            </div>
          ) : (
            <div
              aria-busy="true"
              aria-label="Loading lead"
              className="flex flex-col gap-3 px-6"
            >
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          )
        ) : (
          <LeadForm
            key={sessionKey}
            lead={editLead}
            onClose={onClose}
            onCreated={onCreated}
            onBusyChange={setBusy}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
