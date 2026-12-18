"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Agreement01Icon,
  Building03Icon,
  ContactBookIcon,
  SquareLock02Icon,
} from "@hugeicons/core-free-icons";
import { skipToken } from "@reduxjs/toolkit/query";
import { toast } from "sonner";
import { AccountSelect } from "@/components/accounts/AccountSelect";
import { CatalogItemPicker } from "@/components/catalog/CatalogItemPicker";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import { DatePicker } from "@/components/common/DatePicker";
import { PhoneInput } from "@/components/common/PhoneInput";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import {
  DealValueFields,
  currencyNotReady,
  type DealValueState,
} from "@/components/deals/DealValueFields";
import { useDealCatalogLink } from "@/hooks/useDealCatalogLink";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { usePermission } from "@/hooks/usePermission";
import { isApiError } from "@/lib/api-error";
import { DEAL_TITLE_MAX_LENGTH } from "@/lib/constants";
import { AMOUNT_PATTERN } from "@/lib/deals";
import { cn } from "@/lib/utils";
import { isValidPhone, toE164 } from "@/lib/phone";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListContactsQuery } from "@/store/api/contactsApi";
import { useConvertLeadMutation } from "@/store/api/leadConversionApi";
import { useCheckLeadDuplicatesQuery } from "@/store/api/leadsApi";
import type { AccountOption, ContactSummary, LeadDetail } from "@/types";

type Mode = "existing" | "new";
type FieldKey =
  | "accountId"
  | "name"
  | "website"
  | "contactId"
  | "firstName"
  | "lastName"
  | "email"
  | "phone"
  | "jobTitle"
  | "title"
  | "amount"
  | "currency"
  | "billingInterval"
  | "expectedCloseDate";
type FieldErrors = Partial<Record<FieldKey, string>>;
type PersonKey = "firstName" | "lastName" | "email" | "phone" | "jobTitle";

const EMAIL = /^[^\s@]+@[^\s@]+$/;
/** Matches server/src/conversion/conversion.dto.ts. */
const MAX = {
  name: 200,
  website: 255,
  firstName: 80,
  lastName: 80,
  jobTitle: 120,
  email: 254,
  phone: 40,
  search: 120,
  dealTitle: DEAL_TITLE_MAX_LENGTH,
} as const;
/** Screen order, so focus goes to the first error the person sees. */
const FIELD_ORDER: FieldKey[] = [
  "accountId",
  "name",
  "website",
  "contactId",
  "firstName",
  "lastName",
  "jobTitle",
  "email",
  "phone",
  "title",
  "amount",
  "currency",
  "billingInterval",
  "expectedCloseDate",
];

const DEAL_KEYS: FieldKey[] = [
  "title",
  "amount",
  "currency",
  "billingInterval",
  "expectedCloseDate",
];

/** The server sends "email", "newContact.email" or "newDeal.title"; each belongs to the same input. */
function toFieldKey(path: string): FieldKey | null {
  const key = path.replace(/^new(Account|Contact|Deal)\./, "");
  return FIELD_ORDER.includes(key as FieldKey) ? (key as FieldKey) : null;
}

const SECTION_ICON = {
  company: { icon: Building03Icon, tone: "bg-nav-blue/15 text-nav-blue" },
  contact: { icon: ContactBookIcon, tone: "bg-nav-teal/15 text-nav-teal" },
  deal: { icon: Agreement01Icon, tone: "bg-nav-green/15 text-nav-green" },
} as const;

/** Section icon (as in the sidebar) and title at the start, the section's own choice at the end. */
function SectionHeading({
  titleId,
  title,
  kind,
  children,
}: {
  titleId: string;
  title: string;
  kind: keyof typeof SECTION_ICON;
  children?: ReactNode;
}) {
  const { icon, tone } = SECTION_ICON[kind];
  return (
    <legend className="mb-3 flex min-h-8 w-full items-center justify-between gap-3 p-0">
      <span className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full",
            tone,
          )}
        >
          <HugeiconsIcon icon={icon} strokeWidth={2} className="size-4" />
        </span>
        <span id={titleId} className="text-base font-semibold">
          {title}
        </span>
      </span>
      {children}
    </legend>
  );
}

export function ConvertLeadDialog({
  lead,
  open,
  onClose,
}: {
  lead: LeadDetail;
  open: boolean;
  onClose: () => void;
}) {
  const uid = useId();
  const createAccount = usePermission("ACCOUNTS", "create");
  const createContact = usePermission("CONTACTS", "create");
  const canLinkContact = usePermission("CONTACTS", "edit");
  const canAssignAccount = usePermission("ACCOUNTS", "assign");
  const canAssignContact = usePermission("CONTACTS", "assign");
  const viewDeals = usePermission("DEALS", "view");
  const createDeals = usePermission("DEALS", "create");
  const canAssignDeal = usePermission("DEALS", "assign");
  const { data: me } = useGetMeQuery();
  const ownLead = me?.user.id === lead.owner.id;
  const canCreateAccount = createAccount && (ownLead || canAssignAccount);
  const canCreateContact = createContact && (ownLead || canAssignContact);
  // The deal goes to the lead's assignee, so someone else's lead needs DEALS assign too.
  const canCreateDeal = viewDeals && createDeals && (ownLead || canAssignDeal);
  const [convert, { isLoading: saving }] = useConvertLeadMutation();
  const [accountPick, setAccountPick] = useState<Mode | null>(null);
  const [contactPick, setContactPick] = useState<Mode | null>(null);
  const [account, setAccount] = useState<AccountOption | null>(null);
  const [contact, setContact] = useState<ContactSummary | null>(null);
  const [name, setName] = useState((lead.companyName ?? "").slice(0, MAX.name));
  const [website, setWebsite] = useState("");
  const [first, ...last] = lead.name.trim().split(/\s+/);
  const [person, setPerson] = useState<Record<PersonKey, string>>({
    firstName: first.slice(0, MAX.firstName),
    lastName: last.join(" ").slice(0, MAX.lastName),
    email:
      EMAIL.test(lead.email ?? "") && lead.email!.length <= MAX.email
        ? lead.email!
        : "",
    // A number the lead has but that is not usable as stored still starts in the field.
    phone: (lead.phoneE164 ?? lead.phone ?? "").slice(0, MAX.phone),
    jobTitle: (lead.jobTitle ?? "").slice(0, MAX.jobTitle),
  });
  const [dealTitle, setDealTitle] = useState(
    (lead.companyName ?? lead.name).trim().slice(0, MAX.dealTitle),
  );
  const [dealValue, setDealValue] = useState<DealValueState>({
    amount: "",
    currency: "",
    billingInterval: "ONE_TIME",
    vatMode: "ADDED",
  });
  const [dealDate, setDealDate] = useState("");
  const [search, setSearch] = useState(
    EMAIL.test(lead.email ?? "") ? lead.email! : (lead.phoneE164 ?? lead.name),
  );
  const term = useDebouncedValue(search.trim().slice(0, MAX.search), 300);
  const [error, setError] = useState<string | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const pendingFocus = useRef<FieldKey | null>(null);
  const id = (key: string) => `${uid}-${key}`;
  const clear = (...keys: FieldKey[]) =>
    setErrors((prev) =>
      keys.some((key) => key in prev)
        ? Object.fromEntries(
            Object.entries(prev).filter(
              ([key]) => !keys.includes(key as FieldKey),
            ),
          )
        : prev,
    );
  const errorProps = (key: FieldKey) =>
    errors[key]
      ? {
          "aria-invalid": true as const,
          "aria-describedby": id(`${key}-error`),
        }
      : {};
  const errorText = (key: FieldKey) =>
    errors[key] ? (
      <p
        id={id(`${key}-error`)}
        role="alert"
        className="text-sm text-destructive"
      >
        {errors[key]}
      </p>
    ) : null;

  const lookUp =
    lead.companyName || lead.email
      ? {
          companyName: lead.companyName ?? undefined,
          email: lead.email ?? undefined,
          excludeId: lead.id,
        }
      : skipToken;
  const { currentData: duplicates } = useCheckLeadDuplicatesQuery(
    open ? lookUp : skipToken,
  );
  const companies =
    duplicates?.matches.filter(
      ({ entity, archived }) => entity === "ACCOUNT" && !archived,
    ) ?? [];

  // Visible contacts with the lead's exact email or phone, at any company.
  const { currentData: byEmail } = useListContactsQuery(
    open && lead.email && EMAIL.test(lead.email)
      ? { search: lead.email.slice(0, MAX.search), limit: 25 }
      : skipToken,
  );
  const { currentData: byPhone } = useListContactsQuery(
    open && lead.phoneE164 ? { search: lead.phoneE164, limit: 25 } : skipToken,
  );
  const known = useMemo(() => {
    const email = lead.email?.trim().toLowerCase();
    const found = new Map<string, ContactSummary>();
    for (const item of [...(byEmail?.items ?? []), ...(byPhone?.items ?? [])]) {
      const exact =
        (email && item.email?.toLowerCase() === email) ||
        (lead.phoneE164 && item.phone === lead.phoneE164);
      // The server accepts a contact only at the chosen company, or with none.
      const usable = item.account
        ? !item.account.archived
        : !item.accountHidden && canLinkContact;
      if (exact && usable && !item.archivedAt) found.set(item.id, item);
    }
    return [...found.values()];
  }, [byEmail, byPhone, lead.email, lead.phoneE164, canLinkContact]);

  const accountMode =
    accountPick ??
    (!canCreateAccount || companies.length > 0 ? "existing" : "new");
  const accountId = accountMode === "existing" ? account?.id : undefined;
  const canSearchContacts = Boolean(accountId) || canLinkContact;
  // What the lead already has is shown as text and read from the lead when it is sent.
  const leadCompany = lead.companyName?.trim() ?? "";
  const readOnly = {
    company: leadCompany !== "" && leadCompany.length <= MAX.name,
    name:
      first !== "" &&
      first.length <= MAX.firstName &&
      last.join(" ").length <= MAX.lastName,
    email:
      Boolean(lead.email) &&
      EMAIL.test(lead.email ?? "") &&
      (lead.email ?? "").length <= MAX.email,
    phone:
      Boolean(lead.phoneE164) && (lead.phoneE164 ?? "").length <= MAX.phone,
    jobTitle:
      Boolean(lead.jobTitle?.trim()) &&
      (lead.jobTitle ?? "").trim().length <= MAX.jobTitle,
  };
  const destinationsReady =
    accountMode === "new"
      ? canCreateAccount && (readOnly.company || name.trim() !== "")
      : Boolean(accountId);
  const {
    currentData: contacts,
    isFetching,
    isError,
    refetch,
  } = useListContactsQuery(
    open && canSearchContacts && destinationsReady
      ? {
          accountIds: accountId,
          noAccount: canLinkContact || undefined,
          search: term || undefined,
          limit: 20,
        }
      : skipToken,
  );
  const contactMode =
    contactPick ??
    (!canCreateContact || Boolean(contacts?.items.length) ? "existing" : "new");
  const dealReady = dealTitle.trim() !== "" && !currencyNotReady(dealValue);
  const canSubmit =
    canCreateDeal &&
    destinationsReady &&
    dealReady &&
    (contactMode === "new"
      ? canCreateContact && (readOnly.name || person.firstName.trim() !== "")
      : contact !== null);

  useEffect(() => {
    const key = pendingFocus.current;
    if (!key || saving) return;
    pendingFocus.current = null;
    const target =
      key === "accountId"
        ? `${uid}-account`
        : key === "contactId"
          ? `${uid}-${contact ? "contact-change" : "contact"}`
          : `${uid}-${key}`;
    document.getElementById(target)?.focus();
  }, [errors, saving, contact, uid]);

  // After a switch, focus moves into the section's first field (the switch keeps it if there is none).
  const switched = useRef<"account" | "contact" | null>(null);
  useEffect(() => {
    const which = switched.current;
    if (!which) return;
    switched.current = null;
    const ids =
      which === "account"
        ? accountMode === "existing"
          ? ["account"]
          : ["name", "website"]
        : contactMode === "existing"
          ? ["contact", "contact-change"]
          : ["firstName", "jobTitle", "email", "phone"];
    for (const key of ids) {
      const element = document.getElementById(`${uid}-${key}`);
      if (element && !(element as HTMLInputElement).readOnly) {
        element.focus();
        break;
      }
    }
  });

  // Stable, so the value fields can fill in the default currency without looping.
  const patchDealValue = useCallback((patch: Partial<DealValueState>) => {
    setDealValue((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      const keys = Object.keys(patch);
      return keys.some((key) => key in prev)
        ? Object.fromEntries(
            Object.entries(prev).filter(([key]) => !keys.includes(key)),
          )
        : prev;
    });
  }, []);

  // The deal's service or package and its fill rules (form state only).
  const catalogLink = useDealCatalogLink({
    initial: null,
    value: dealValue,
    patchValue: patchDealValue,
  });

  function chooseAccount(mode: Mode, option: AccountOption | null = null) {
    setAccountPick(mode);
    setAccount(option);
    clear("accountId", "contactId");
    // A contact without a company fits any choice; keep it.
    if (contact?.account) {
      setContact(null);
      setContactPick((pick) => (pick === "new" ? "new" : null));
    }
  }

  function chooseKnown(item: ContactSummary) {
    setContactPick("existing");
    setContact(item);
    clear("contactId", "accountId");
    if (item.account) {
      setAccountPick("existing");
      setAccount({
        id: item.account.id,
        name: item.account.name,
        domain: null,
      });
    }
  }

  /** The dialog unmounts at once, so hand focus to something that still exists. */
  function finish(converted: boolean) {
    onClose();
    window.setTimeout(() => {
      const target =
        (!converted && document.getElementById("lead-convert")) ||
        document.getElementById("lead-heading");
      target?.focus();
    }, 50);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || saving) return;
    if (accountMode === "existing" && !accountId) return;
    if (contactMode === "existing" && !contact) return;
    setError(null);
    setErrors({});
    setCatalogError(null);
    const amount = dealValue.amount.trim();
    if (amount !== "" && !AMOUNT_PATTERN.test(amount)) {
      pendingFocus.current = "amount";
      setErrors({ amount: "Enter an amount like 12500 or 12500.50" });
      return;
    }
    let phone = person.phone;
    if (
      contactMode === "new" &&
      !readOnly.phone &&
      phone.replace(/\D/g, "") !== ""
    ) {
      if ((await isValidPhone(phone)) === false) {
        pendingFocus.current = "phone";
        setErrors({ phone: "Enter a valid phone number" });
        return;
      }
      phone = (await toE164(phone)) ?? phone;
    }
    try {
      await convert({
        id: lead.id,
        ...(accountMode === "existing" && accountId
          ? { accountId }
          : {
              newAccount: {
                name: readOnly.company ? leadCompany : name,
                website: website.trim() || undefined,
              },
            }),
        ...(contactMode === "existing" && contact
          ? { contactId: contact.id }
          : {
              newContact: {
                firstName: readOnly.name ? first : person.firstName,
                lastName: readOnly.name ? last.join(" ") : person.lastName,
                email: readOnly.email ? (lead.email ?? "") : person.email,
                phone: readOnly.phone ? (lead.phoneE164 ?? "") : phone,
                jobTitle: readOnly.jobTitle
                  ? (lead.jobTitle ?? "").trim()
                  : person.jobTitle,
              },
            }),
        newDeal: {
          title: dealTitle.trim(),
          amount: amount || undefined,
          currency: dealValue.currency,
          billingInterval: dealValue.billingInterval,
          vatMode: dealValue.vatMode,
          ...catalogLink.request,
          expectedCloseDate: dealDate || undefined,
        },
      }).unwrap();
      toast.success("Lead converted");
      finish(true);
    } catch (failure) {
      if (!isApiError(failure)) {
        setError("Could not convert the lead. Try again.");
        return;
      }
      const shown = (key: FieldKey) =>
        key === "accountId"
          ? accountMode === "existing"
          : key === "name" || key === "website"
            ? accountMode === "new"
            : key === "contactId"
              ? contactMode === "existing"
              : DEAL_KEYS.includes(key) || contactMode === "new";
      const placed: FieldErrors = {};
      const rest: string[] = [];
      // Catalog errors go under the picker, as in the deal sheet.
      const catalogMessages = [
        ...(failure.fieldErrors?.["newDeal.serviceId"] ??
          failure.fieldErrors?.serviceId ??
          []),
        ...(failure.fieldErrors?.["newDeal.packageId"] ??
          failure.fieldErrors?.packageId ??
          []),
      ];
      setCatalogError(
        catalogMessages.length > 0 ? catalogMessages.join(". ") : null,
      );
      const entries = Object.entries(failure.fieldErrors ?? {}).filter(
        ([path]) => !/(^|\.)(serviceId|packageId)$/.test(path),
      );
      for (const [path, messages] of entries) {
        const key = toFieldKey(path);
        if (key && shown(key) && !placed[key]) placed[key] = messages.join(" ");
        else rest.push(...messages);
      }
      pendingFocus.current = FIELD_ORDER.find((key) => placed[key]) ?? null;
      setErrors(placed);
      setError(
        entries.length === 0
          ? failure.message
          : rest.length > 0
            ? rest.join(" ")
            : null,
      );
    }
  }

  const field = (
    key: PersonKey,
    label: string,
    type = "text",
    required = false,
  ) => (
    <div className="grid min-w-0 content-start gap-1.5">
      <Label htmlFor={id(key)}>{label}</Label>
      <Input
        id={id(key)}
        type={type}
        required={required}
        maxLength={MAX[key]}
        placeholder={required ? undefined : "Optional"}
        value={person[key]}
        {...errorProps(key)}
        onChange={(event) => {
          setContactPick("new");
          clear(key);
          setPerson({ ...person, [key]: event.target.value });
        }}
      />
      {errorText(key)}
    </div>
  );

  /** A value the lead already has: a read-only field with a lock. */
  const fromLead = (
    key: FieldKey,
    label: string,
    value: string,
    errorKeys: FieldKey[] = [key],
  ) => {
    const failed = errorKeys.filter((errorKey) => errors[errorKey]);
    return (
      <div className="grid min-w-0 content-start gap-1.5">
        <Label htmlFor={id(key)}>{label}</Label>
        <InputGroup className="border-transparent bg-muted">
          <InputGroupInput
            id={id(key)}
            readOnly
            value={value}
            title={value}
            className="text-ellipsis"
            aria-invalid={failed.length > 0 ? true : undefined}
            aria-describedby={
              failed.map((errorKey) => id(`${errorKey}-error`)).join(" ") ||
              undefined
            }
          />
          <InputGroupAddon align="inline-end">
            <HugeiconsIcon
              icon={SquareLock02Icon}
              strokeWidth={2}
              aria-hidden="true"
              className="size-3.5"
            />
          </InputGroupAddon>
        </InputGroup>
        {errorKeys.map((errorKey) => (
          <Fragment key={errorKey}>{errorText(errorKey)}</Fragment>
        ))}
      </div>
    );
  };

  const showLeadNote =
    (accountMode === "new" && readOnly.company) ||
    (contactMode === "new" &&
      (readOnly.name || readOnly.jobTitle || readOnly.email || readOnly.phone));
  const canSwitchAccount = canCreateAccount;
  const canSwitchContact = canCreateContact;

  if (!canCreateDeal) {
    return (
      <Dialog open={open} onOpenChange={(next) => !next && finish(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>You can&apos;t convert this lead</DialogTitle>
            <DialogDescription>
              {viewDeals && createDeals
                ? "Converting a lead creates a deal, and you can't create one for another person. Ask an admin to convert it."
                : "Converting a lead creates a deal, and you can't create deals. Ask an admin to convert it."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" onClick={() => finish(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) finish(false);
      }}
    >
      <ScrollDialogContent
        className="gap-6 sm:max-w-2xl"
        showCloseButton={!saving}
      >
        <DialogHeader className="pe-6">
          <DialogTitle>Convert lead</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            New records go to {lead.owner.name}.
            {showLeadNote &&
              " Locked details come from the lead. Edit the lead to change them."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid min-w-0 gap-8">
          {known.length > 0 && (
            <section
              aria-labelledby={id("known")}
              className="grid min-w-0 gap-3"
            >
              <h3 id={id("known")} className="font-semibold">
                Already in your contacts
              </h3>
              <ul className="grid gap-3">
                {known.map((item) => {
                  const selected = contact?.id === item.id;
                  return (
                    <li
                      key={item.id}
                      className="flex min-w-0 items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-medium wrap-anywhere">{item.name}</p>
                        <p className="text-sm wrap-anywhere text-muted-foreground">
                          {item.account?.name ?? "No company"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={selected ? "default" : "outline"}
                        aria-pressed={selected}
                        aria-label={`${selected ? "Selected" : "Use"} ${item.name}`}
                        disabled={saving}
                        className="shrink-0"
                        onClick={() => chooseKnown(item)}
                      >
                        {selected ? "Selected" : "Use"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <fieldset
            disabled={saving}
            aria-labelledby={id("company-title")}
            className="grid min-w-0 gap-4"
            onFocusCapture={() => setAccountPick((pick) => pick ?? accountMode)}
          >
            <SectionHeading
              titleId={id("company-title")}
              title="Company"
              kind="company"
            >
              {canSwitchAccount && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={saving}
                  onClick={() => {
                    switched.current = "account";
                    chooseAccount(
                      accountMode === "existing" ? "new" : "existing",
                    );
                  }}
                >
                  {accountMode === "existing" ? "Create new" : "Use existing"}
                  <span className="sr-only"> company</span>
                </Button>
              )}
            </SectionHeading>
            {accountMode === "existing" ? (
              <>
                <div className="grid min-w-0 content-start gap-1.5">
                  <Label htmlFor={id("account")}>Find a company</Label>
                  <AccountSelect
                    id={id("account")}
                    value={account}
                    onChange={(value) => chooseAccount("existing", value)}
                    disabled={saving}
                    invalid={Boolean(errors.accountId)}
                    describedBy={
                      errors.accountId ? id("accountId-error") : undefined
                    }
                  />
                  {errorText("accountId")}
                </div>
                {!account && companies.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {companies.map((match) => (
                      <Button
                        key={match.id}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="max-w-full"
                        onClick={() =>
                          chooseAccount("existing", {
                            id: match.id,
                            name: match.name,
                            domain: match.detail,
                          })
                        }
                      >
                        <span className="truncate">{match.name}</span>
                      </Button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
                {readOnly.company ? (
                  fromLead("name", "Company name", leadCompany)
                ) : (
                  <div className="grid min-w-0 content-start gap-1.5">
                    <Label htmlFor={id("name")}>Company name</Label>
                    <Input
                      id={id("name")}
                      required
                      maxLength={MAX.name}
                      value={name}
                      {...errorProps("name")}
                      onChange={(event) => {
                        setAccountPick("new");
                        clear("name");
                        setName(event.target.value);
                      }}
                    />
                    {errorText("name")}
                  </div>
                )}
                <div className="grid min-w-0 content-start gap-1.5">
                  <Label htmlFor={id("website")}>Website</Label>
                  <Input
                    id={id("website")}
                    maxLength={MAX.website}
                    placeholder="Optional"
                    value={website}
                    {...errorProps("website")}
                    onChange={(event) => {
                      setAccountPick("new");
                      clear("website");
                      setWebsite(event.target.value);
                    }}
                  />
                  {errorText("website")}
                </div>
              </div>
            )}
          </fieldset>
          <fieldset
            disabled={saving}
            aria-labelledby={id("contact-title")}
            className="grid min-w-0 gap-4"
            onFocusCapture={() => setContactPick((pick) => pick ?? contactMode)}
          >
            <SectionHeading
              titleId={id("contact-title")}
              title="Contact"
              kind="contact"
            >
              {canSwitchContact && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={saving}
                  onClick={() => {
                    switched.current = "contact";
                    setContactPick(
                      contactMode === "existing" ? "new" : "existing",
                    );
                  }}
                >
                  {contactMode === "existing" ? "Create new" : "Use existing"}
                  <span className="sr-only"> contact</span>
                </Button>
              )}
            </SectionHeading>
            {contactMode === "existing" ? (
              <div className="grid min-w-0 content-start gap-1.5">
                {contact ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 font-medium wrap-anywhere">
                        {contact.name}
                        {contact.account ? ` · ${contact.account.name}` : ""}
                      </p>
                      <Button
                        id={id("contact-change")}
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="shrink-0"
                        {...errorProps("contactId")}
                        onClick={() => setContact(null)}
                      >
                        Change
                      </Button>
                    </div>
                    {errorText("contactId")}
                  </>
                ) : (
                  <>
                    <Label htmlFor={id("contact")}>Find a contact</Label>
                    <Input
                      id={id("contact")}
                      type="search"
                      maxLength={MAX.search}
                      placeholder="Search name, email or phone"
                      disabled={!canSearchContacts || !destinationsReady}
                      value={search}
                      {...errorProps("contactId")}
                      onChange={(event) => {
                        clear("contactId");
                        setSearch(event.target.value);
                      }}
                    />
                    {errorText("contactId")}
                    {isError && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void refetch()}
                      >
                        Retry contact search
                      </Button>
                    )}
                    {!isError && (
                      <p
                        role="status"
                        className="text-xs text-muted-foreground"
                      >
                        {isFetching
                          ? "Searching contacts…"
                          : !destinationsReady
                            ? "Choose a company first."
                            : !canSearchContacts
                              ? "Choose an existing company to find its contacts."
                              : contacts?.items.length === 0
                                ? "No matching contacts."
                                : null}
                      </p>
                    )}
                    {contacts?.items.length ? (
                      <ul className="max-h-40 divide-y overflow-y-auto">
                        {contacts.items.map((item) => (
                          <li key={item.id}>
                            <Button
                              type="button"
                              variant="ghost"
                              className="h-auto w-full justify-start text-start whitespace-normal"
                              onClick={() => {
                                setContactPick("existing");
                                clear("contactId");
                                setContact(item);
                              }}
                            >
                              <span className="min-w-0 wrap-anywhere">
                                {item.name}
                                {item.account ? ` · ${item.account.name}` : ""}
                              </span>
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </>
                )}
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {readOnly.name ? (
                  fromLead("firstName", "Name", lead.name.trim(), [
                    "firstName",
                    "lastName",
                  ])
                ) : (
                  <>
                    {field("firstName", "First name", "text", true)}
                    {field("lastName", "Last name")}
                  </>
                )}
                {readOnly.jobTitle
                  ? fromLead(
                      "jobTitle",
                      "Job title",
                      (lead.jobTitle ?? "").trim(),
                    )
                  : field("jobTitle", "Job title")}
                {readOnly.email
                  ? fromLead("email", "Email", lead.email ?? "")
                  : field("email", "Email", "email")}
                {readOnly.phone ? (
                  fromLead("phone", "Phone", lead.phoneE164 ?? "")
                ) : (
                  <div className="grid min-w-0 content-start gap-1.5">
                    <Label htmlFor={id("phone")}>Phone</Label>
                    <PhoneInput
                      id={id("phone")}
                      value={person.phone}
                      invalid={Boolean(errors.phone)}
                      describedBy={errors.phone ? id("phone-error") : undefined}
                      disabled={saving}
                      onChange={(next) => {
                        setContactPick("new");
                        clear("phone");
                        setPerson((prev) => ({ ...prev, phone: next }));
                      }}
                    />
                    {errorText("phone")}
                  </div>
                )}
              </div>
            )}
          </fieldset>
          <fieldset
            disabled={saving}
            aria-labelledby={id("deal-title-heading")}
            className="grid min-w-0 gap-4"
          >
            <SectionHeading
              titleId={id("deal-title-heading")}
              title="Deal"
              kind="deal"
            />
            <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
              <div className="grid min-w-0 content-start gap-1.5">
                <Label htmlFor={id("title")}>Deal title</Label>
                <Input
                  id={id("title")}
                  required
                  maxLength={MAX.dealTitle}
                  value={dealTitle}
                  {...errorProps("title")}
                  onChange={(event) => {
                    clear("title");
                    setDealTitle(event.target.value);
                  }}
                />
                {errorText("title")}
              </div>
              <div className="grid min-w-0 content-start gap-1.5">
                <Label htmlFor={id("expectedCloseDate")}>
                  Expected close date
                </Label>
                <DatePicker
                  id={id("expectedCloseDate")}
                  label="Expected close date"
                  value={dealDate}
                  disabled={saving}
                  invalid={Boolean(errors.expectedCloseDate)}
                  describedBy={
                    errors.expectedCloseDate
                      ? id("expectedCloseDate-error")
                      : undefined
                  }
                  onChange={(next) => {
                    clear("expectedCloseDate");
                    setDealDate(next);
                  }}
                />
                {errorText("expectedCloseDate")}
              </div>
            </div>
            <CatalogItemPicker
              id={id("catalog-item")}
              link={catalogLink}
              billingInterval={dealValue.billingInterval}
              error={catalogError ?? undefined}
              disabled={saving}
            />
            <DealValueFields
              idPrefix={uid}
              value={dealValue}
              errors={errors}
              disabled={saving}
              onChange={catalogLink.onValueChange}
              gridClassName="grid-cols-2 sm:grid-cols-3"
            />
          </fieldset>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => finish(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit || saving}>
              {saving ? "Converting…" : "Convert lead"}
            </Button>
          </DialogFooter>
        </form>
      </ScrollDialogContent>
    </Dialog>
  );
}
