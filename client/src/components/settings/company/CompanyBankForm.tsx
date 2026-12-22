"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { SettingRow } from "@/components/common/SettingRow";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api-error";
import {
  useGetCompanyBankQuery,
  useSaveCompanyBankMutation,
} from "@/store/api/proformasApi";
import type { CompanyBank } from "@/types";

type Draft = {
  accountName: string;
  bankName: string;
  branch: string;
  accountNumber: string;
  iban: string;
  swift: string;
};
type FieldKey = keyof Draft;
type Errors = Partial<Record<FieldKey, string>>;

const NAME_MAX = 120;
const ACCOUNT_NUMBER_MAX = 34;
const cleanText = (value: string) => value.replace(/\s+/g, " ").trim();
const cleanIban = (value: string) => value.replace(/\s+/g, "").toUpperCase();

/** The ISO 7064 mod-97 check of an IBAN, done in chunks so no big number is needed. Not money. */
function ibanChecksumOk(iban: string): boolean {
  const moved = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const char of moved) {
    const digits = /[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

function toDraft(data: CompanyBank): Draft {
  return {
    accountName: data.bank?.accountName ?? "",
    bankName: data.bank?.bankName ?? "",
    branch: data.bank?.branch ?? "",
    accountNumber: data.bank?.accountNumber ?? "",
    iban: data.bank?.iban ?? "",
    swift: data.bank?.swift ?? "",
  };
}

function signature(draft: Draft): string {
  return JSON.stringify([
    draft.accountName.trim(),
    draft.bankName.trim(),
    cleanText(draft.branch),
    cleanText(draft.accountNumber),
    cleanIban(draft.iban),
    draft.swift.trim().toUpperCase(),
  ]);
}

function check(draft: Draft): Errors {
  const errors: Errors = {};
  const account = draft.accountName.trim();
  if (!account) errors.accountName = "Enter the account name";
  else if (account.length > NAME_MAX)
    errors.accountName = `Use ${NAME_MAX} characters or fewer`;
  const bank = draft.bankName.trim();
  if (!bank) errors.bankName = "Enter the bank name";
  else if (bank.length > NAME_MAX)
    errors.bankName = `Use ${NAME_MAX} characters or fewer`;
  if (cleanText(draft.branch).length > NAME_MAX)
    errors.branch = `Use ${NAME_MAX} characters or fewer`;
  const accountNumber = cleanText(draft.accountNumber);
  if (accountNumber.length > ACCOUNT_NUMBER_MAX)
    errors.accountNumber = `Use ${ACCOUNT_NUMBER_MAX} characters or fewer`;
  else if (accountNumber && !/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(accountNumber))
    errors.accountNumber = "Use letters, digits, spaces or dashes";
  const iban = cleanIban(draft.iban);
  if (!iban) errors.iban = "Enter the IBAN";
  else if (
    !/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban) ||
    !ibanChecksumOk(iban)
  )
    errors.iban = "This IBAN is not valid. Check it and try again";
  const swift = draft.swift.trim().toUpperCase();
  if (swift && !/^([A-Z0-9]{8}|[A-Z0-9]{11})$/.test(swift))
    errors.swift = "Use 8 or 11 letters and digits";
  return errors;
}

function BankForm({
  data,
  onReload,
}: {
  data: CompanyBank;
  onReload: () => void;
}) {
  const uid = useId();
  const [save, { isLoading }] = useSaveCompanyBankMutation();
  const [base] = useState(() => toDraft(data));
  const [draft, setDraft] = useState<Draft>(base);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<{
    message: string;
    stale: boolean;
  } | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const submitting = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const dirty = signature(draft) !== signature(base);

  function change(key: FieldKey, value: string) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }

  /** Saves or removes the details; true when it worked. A failed removal is shown in its dialog. */
  async function run(
    bank: CompanyBank["bank"],
    done: string,
  ): Promise<boolean> {
    if (submitting.current) return false;
    submitting.current = true;
    setFailure(null);
    try {
      await save({ bank, updatedAt: data.updatedAt }).unwrap();
      toast.success(done);
      return true;
    } catch (error) {
      if (bank === null) {
        setRemoveError(
          isApiError(error)
            ? error.message
            : "Could not remove the bank details. Try again.",
        );
        return false;
      }
      if (!isApiError(error)) {
        setFailure({ message: "Could not save. Try again.", stale: false });
        return false;
      }
      const placed: Errors = {};
      for (const [name, messages] of Object.entries(error.fieldErrors ?? {})) {
        // The server names nested fields "bank.iban".
        const key = name.replace(/^bank\./, "");
        if (key in draft && messages[0]) placed[key as FieldKey] = messages[0];
      }
      setErrors(placed);
      setFailure(
        Object.keys(placed).length > 0
          ? null
          : { message: error.message, stale: error.status === 409 },
      );
      return false;
    } finally {
      submitting.current = false;
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!dirty || submitting.current) return;
    const found = check(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() =>
        formRef.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
      return;
    }
    void run(
      {
        accountName: draft.accountName.trim(),
        bankName: draft.bankName.trim(),
        branch: cleanText(draft.branch) || null,
        accountNumber: cleanText(draft.accountNumber) || null,
        iban: cleanIban(draft.iban),
        swift: draft.swift.trim().toUpperCase() || null,
      },
      "Bank details saved",
    );
  }

  const errorText = (key: FieldKey) =>
    errors[key] ? (
      <p
        id={`${uid}-${key}-error`}
        role="alert"
        className="text-sm text-destructive"
      >
        {errors[key]}
      </p>
    ) : null;
  const invalid = (key: FieldKey) =>
    errors[key]
      ? { "aria-invalid": true as const, "aria-describedby": `${uid}-${key}-error` }
      : {};

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <SettingRow
        id={`${uid}-bank`}
        title="Bank details"
        hint="Printed on proforma invoices, so clients know where to pay. Only people who can change company settings can edit them."
      >
        <div className="grid max-w-xl gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-accountName`}>Account name</Label>
            <Input
              id={`${uid}-accountName`}
              value={draft.accountName}
              maxLength={NAME_MAX}
              disabled={isLoading}
              {...invalid("accountName")}
              onChange={(e) => change("accountName", e.target.value)}
            />
            {errorText("accountName")}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid content-start gap-1.5">
              <Label htmlFor={`${uid}-bankName`}>Bank name</Label>
              <Input
                id={`${uid}-bankName`}
                value={draft.bankName}
                maxLength={NAME_MAX}
                disabled={isLoading}
                {...invalid("bankName")}
                onChange={(e) => change("bankName", e.target.value)}
              />
              {errorText("bankName")}
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor={`${uid}-branch`}>Branch (optional)</Label>
              <Input
                id={`${uid}-branch`}
                value={draft.branch}
                maxLength={NAME_MAX}
                disabled={isLoading}
                {...invalid("branch")}
                onChange={(e) => change("branch", e.target.value)}
              />
              {errorText("branch")}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-accountNumber`}>Account number (optional)</Label>
            <Input
              id={`${uid}-accountNumber`}
              value={draft.accountNumber}
              maxLength={ACCOUNT_NUMBER_MAX}
              disabled={isLoading}
              spellCheck={false}
              inputMode="text"
              className="tabular-nums"
              {...invalid("accountNumber")}
              onChange={(e) => change("accountNumber", e.target.value)}
            />
            {errorText("accountNumber")}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-iban`}>IBAN</Label>
            <Input
              id={`${uid}-iban`}
              value={draft.iban}
              maxLength={42}
              disabled={isLoading}
              autoCapitalize="characters"
              spellCheck={false}
              className="uppercase tabular-nums"
              {...invalid("iban")}
              onChange={(e) => change("iban", e.target.value.toUpperCase())}
            />
            {errorText("iban")}
          </div>
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor={`${uid}-swift`}>SWIFT (optional)</Label>
            <Input
              id={`${uid}-swift`}
              value={draft.swift}
              maxLength={11}
              disabled={isLoading}
              autoCapitalize="characters"
              spellCheck={false}
              className="uppercase tabular-nums"
              {...invalid("swift")}
              onChange={(e) => change("swift", e.target.value.toUpperCase())}
            />
            {errorText("swift")}
          </div>
        </div>
      </SettingRow>

      <div aria-live="polite">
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

      <div className="flex flex-wrap justify-end gap-2">
        {data.bank ? (
          <AlertDialog
            open={removeOpen}
            onOpenChange={(next) => {
              if (isLoading) return;
              setRemoveOpen(next);
              if (!next) setRemoveError("");
            }}
          >
            <AlertDialogTrigger
              render={
                <Button type="button" variant="outline" disabled={isLoading}>
                  Remove bank details
                </Button>
              }
            />
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove the bank details?</AlertDialogTitle>
                <AlertDialogDescription>
                  New proformas will not show how to pay by bank transfer. Proformas
                  already sent keep the details they were sent with.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div aria-live="polite">
                {removeError ? (
                  <Alert variant="destructive">
                    <AlertDescription>{removeError}</AlertDescription>
                  </Alert>
                ) : null}
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isLoading}>Cancel</AlertDialogCancel>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={isLoading}
                  onClick={async () => {
                    setRemoveError("");
                    if (await run(null, "Bank details removed")) setRemoveOpen(false);
                  }}
                >
                  {isLoading ? "Removing…" : "Remove"}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null}
        <Button
          type="button"
          variant="outline"
          disabled={isLoading || !dirty}
          onClick={() => {
            setDraft(base);
            setErrors({});
            setFailure(null);
          }}
        >
          Discard
        </Button>
        <Button type="submit" disabled={isLoading || !dirty}>
          {isLoading ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

/** Settings > Company: the "Bank details" card, saved on its own. It has its own loading and error states. */
export function CompanyBankForm() {
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useGetCompanyBankQuery(undefined, { refetchOnMountOrArgChange: true });
  const bank = currentData ?? (isError ? undefined : data);
  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading bank details"
        className="flex flex-col gap-2"
      >
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    );
  }
  if (!bank) {
    return (
      <div className="flex flex-col gap-3">
        <Alert variant="destructive">
          <AlertTitle>The bank details could not be loaded</AlertTitle>
          <AlertDescription>Something went wrong. Try again.</AlertDescription>
        </Alert>
        <div>
          <Button
            variant="secondary"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            Retry
          </Button>
        </div>
      </div>
    );
  }
  return (
    <BankForm
      key={bank.updatedAt ?? "none"}
      data={bank}
      onReload={() => void refetch()}
    />
  );
}
