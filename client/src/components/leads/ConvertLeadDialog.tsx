"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { toast } from "sonner";
import { AccountSelect } from "@/components/accounts/AccountSelect";
import { OptionSelect } from "@/components/common/OptionSelect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DealValueFields,
  currencyNotReady,
  type DealValueState,
} from "@/components/deals/DealValueFields";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { usePermission } from "@/hooks/usePermission";
import { isApiError } from "@/lib/api-error";
import { DEAL_TITLE_MAX_LENGTH } from "@/lib/constants";
import { AMOUNT_PATTERN } from "@/lib/deals";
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
  "email",
  "phone",
  "jobTitle",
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
    phone: (lead.phoneE164 ?? "").slice(0, MAX.phone),
    jobTitle: (lead.jobTitle ?? "").slice(0, MAX.jobTitle),
  });
  const [createDeal, setCreateDeal] = useState(true);
  const [dealTitle, setDealTitle] = useState(
    (lead.companyName ?? lead.name).trim().slice(0, MAX.dealTitle),
  );
  const [dealValue, setDealValue] = useState<DealValueState>({
    amount: "",
    currency: "",
    billingInterval: "ONE_TIME",
  });
  const [dealDate, setDealDate] = useState("");
  const wantsDeal = canCreateDeal && createDeal;
  const [search, setSearch] = useState(
    EMAIL.test(lead.email ?? "") ? lead.email! : (lead.phoneE164 ?? lead.name),
  );
  const term = useDebouncedValue(search.trim().slice(0, MAX.search), 300);
  const [error, setError] = useState<string | null>(null);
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
  const destinationsReady =
    accountMode === "new"
      ? canCreateAccount && name.trim() !== ""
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
  const dealReady =
    !wantsDeal || (dealTitle.trim() !== "" && !currencyNotReady(dealValue));
  const canSubmit =
    destinationsReady &&
    dealReady &&
    (contactMode === "new"
      ? canCreateContact && person.firstName.trim() !== ""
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
    if (wantsDeal) {
      const amount = dealValue.amount.trim();
      if (amount !== "" && !AMOUNT_PATTERN.test(amount)) {
        pendingFocus.current = "amount";
        setErrors({ amount: "Enter an amount like 12500 or 12500.50" });
        return;
      }
    }
    try {
      await convert({
        id: lead.id,
        ...(accountMode === "existing" && accountId
          ? { accountId }
          : { newAccount: { name, website: website.trim() || undefined } }),
        ...(contactMode === "existing" && contact
          ? { contactId: contact.id }
          : { newContact: person }),
        ...(wantsDeal
          ? {
              newDeal: {
                title: dealTitle.trim(),
                amount: dealValue.amount.trim() || undefined,
                currency: dealValue.currency,
                billingInterval: dealValue.billingInterval,
                expectedCloseDate: dealDate || undefined,
              },
            }
          : {}),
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
              : DEAL_KEYS.includes(key)
                ? wantsDeal
                : contactMode === "new";
      const placed: FieldErrors = {};
      const rest: string[] = [];
      const entries = Object.entries(failure.fieldErrors ?? {});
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

  const modeOptions = (noun: string, canCreate: boolean) => [
    { value: "existing", label: `Use an existing ${noun}` },
    ...(canCreate ? [{ value: "new", label: `Create a ${noun}` }] : []),
  ];
  const field = (
    key: PersonKey,
    label: string,
    type = "text",
    required = false,
  ) => (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={id(key)}>{label}</Label>
      <Input
        id={id(key)}
        type={type}
        required={required}
        maxLength={MAX[key]}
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

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) finish(false);
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto sm:max-w-lg"
        showCloseButton={!saving}
      >
        <DialogHeader className="pe-6">
          <DialogTitle>Convert lead</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            Link {lead.name} to a company and contact. New records will be
            assigned to {lead.owner.name}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid min-w-0 gap-5">
          {known.length > 0 && (
            <section
              aria-labelledby={id("known")}
              className="grid min-w-0 gap-2"
            >
              <h3 id={id("known")} className="font-semibold">
                Already in your contacts
              </h3>
              <ul className="grid gap-2">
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
            className="grid min-w-0 gap-3"
            onFocusCapture={() => setAccountPick((pick) => pick ?? accountMode)}
          >
            <legend className="mb-2 font-semibold">Company</legend>
            <OptionSelect
              aria-label="Company action"
              options={modeOptions("company", canCreateAccount)}
              value={accountMode}
              onChange={(mode) =>
                chooseAccount(mode === "existing" ? "existing" : "new")
              }
              disabled={saving}
            />
            {accountMode === "existing" ? (
              <>
                <div className="grid gap-1.5">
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
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid min-w-0 gap-1.5">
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
                <div className="grid min-w-0 gap-1.5">
                  <Label htmlFor={id("website")}>Website</Label>
                  <Input
                    id={id("website")}
                    maxLength={MAX.website}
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
            className="grid min-w-0 gap-3"
            onFocusCapture={() => setContactPick((pick) => pick ?? contactMode)}
          >
            <legend className="mb-2 font-semibold">Contact</legend>
            <OptionSelect
              aria-label="Contact action"
              options={modeOptions("contact", canCreateContact)}
              value={contactMode}
              onChange={(mode) =>
                setContactPick(mode === "existing" ? "existing" : "new")
              }
              disabled={saving}
            />
            {contactMode === "existing" ? (
              <div className="grid gap-2">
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
              <div className="grid gap-3 sm:grid-cols-2">
                {field("firstName", "First name", "text", true)}
                {field("lastName", "Last name")}
                {field("email", "Email", "email")}
                {field("phone", "Phone", "tel")}
                {field("jobTitle", "Job title")}
              </div>
            )}
          </fieldset>
          {canCreateDeal && (
            <fieldset disabled={saving} className="grid min-w-0 gap-3">
              <legend className="mb-2 font-semibold">Deal</legend>
              <div className="flex items-center gap-2">
                <Checkbox
                  id={id("create-deal")}
                  checked={createDeal}
                  disabled={saving}
                  onCheckedChange={(checked) => setCreateDeal(checked)}
                />
                <Label htmlFor={id("create-deal")}>Create a deal</Label>
              </div>
              {createDeal && (
                <>
                  <div className="grid min-w-0 gap-1.5">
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
                  <DealValueFields
                    idPrefix={uid}
                    value={dealValue}
                    errors={errors}
                    disabled={saving}
                    onChange={patchDealValue}
                  />
                  <div className="grid min-w-0 gap-1.5">
                    <Label htmlFor={id("expectedCloseDate")}>
                      Expected close date
                    </Label>
                    <Input
                      id={id("expectedCloseDate")}
                      type="date"
                      value={dealDate}
                      className="sm:w-48"
                      {...errorProps("expectedCloseDate")}
                      onChange={(event) => {
                        clear("expectedCloseDate");
                        setDealDate(event.target.value);
                      }}
                    />
                    {errorText("expectedCloseDate")}
                  </div>
                </>
              )}
            </fieldset>
          )}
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
      </DialogContent>
    </Dialog>
  );
}
