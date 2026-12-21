"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/common/DatePicker";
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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api-error";
import { formatDay } from "@/lib/deals";
import { firstWords, laterWords } from "@/lib/proformas";
import { cn } from "@/lib/utils";
import {
  useCreateProformaMutation,
  useListDealProformasQuery,
} from "@/store/api/proformasApi";
import type {
  DealProformas,
  ProformaDetail,
  ProformaPurpose,
} from "@/types";

type Create = DealProformas["create"];

/** What the first payment is, in words, from the source the server chose. */
function sourceText(create: Create): string {
  return create.source.kind === "QUOTATION"
    ? `The amount the client accepted in ${create.source.number}`
    : "The lines come from the deal";
}

function Choice({
  chosen,
  disabled,
  title,
  hint,
  reason,
  onChoose,
}: {
  chosen: boolean;
  disabled: boolean;
  title: string;
  hint: string;
  reason: string | null;
  onChoose: () => void;
}) {
  return (
    <div className="grid gap-1">
      <Button
        type="button"
        variant="outline"
        aria-pressed={chosen}
        disabled={disabled}
        className={cn(
          "h-auto justify-start py-2 text-start whitespace-normal",
          chosen && "border-foreground/50 bg-muted font-semibold",
        )}
        onClick={onChoose}
      >
        <span className="grid gap-0.5">
          <span>{title}</span>
          <span className="text-xs font-normal text-muted-foreground">
            {hint}
          </span>
        </span>
      </Button>
      {disabled && reason ? (
        <p className="text-xs text-muted-foreground">{reason}</p>
      ) : null}
    </div>
  );
}

function Form({
  dealId,
  create,
  onClose,
  onCreated,
}: {
  dealId: string;
  create: Create;
  onClose: () => void;
  onCreated: (proforma: ProformaDetail) => void;
}) {
  const uid = useId();
  const [createProforma, { isLoading }] = useCreateProformaMutation();
  const oneTime = create.billingInterval === "ONE_TIME";
  // The later choice is the start when the first payment is taken or has arrived.
  const defaultPurpose: ProformaPurpose =
    !oneTime &&
    (create.firstPaidOn !== null || !create.first.available) &&
    create.later.available
      ? "LATER_PERIOD"
      : "FIRST_PAYMENT";
  const [chosen, setChosen] = useState<ProformaPurpose | null>(null);
  const purpose = chosen ?? defaultPurpose;
  const [start, setStart] = useState<string | null>(null);
  const startValue = start ?? create.later.suggestedStart ?? "";
  const [startError, setStartError] = useState("");
  const [failure, setFailure] = useState("");
  const submitting = useRef(false);

  const canSubmit =
    purpose === "FIRST_PAYMENT"
      ? create.first.available
      : create.later.available;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !canSubmit) return;
    setFailure("");
    setStartError("");
    if (purpose === "LATER_PERIOD" && !startValue) {
      setStartError("Choose the first day of the period");
      return;
    }
    submitting.current = true;
    try {
      const created = await createProforma({
        dealId,
        body:
          purpose === "LATER_PERIOD"
            ? { purpose, periodStart: startValue }
            : { purpose },
      }).unwrap();
      toast.success("Proforma created");
      onClose();
      onCreated(created);
    } catch (error) {
      if (!isApiError(error)) {
        setFailure("Could not create the proforma. Try again.");
        return;
      }
      const field = error.fieldErrors?.periodStart?.[0];
      if (field) setStartError(field);
      else setFailure(error.message);
    } finally {
      submitting.current = false;
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Create proforma</DialogTitle>
        <DialogDescription>
          {oneTime
            ? "A proforma asks the client for the whole amount."
            : "Choose what the client is asked to pay."}
        </DialogDescription>
      </DialogHeader>

      {create.firstPaidOn ? (
        <p className="text-sm text-muted-foreground" role="status">
          The first payment arrived on {formatDay(create.firstPaidOn)}.
        </p>
      ) : null}

      {oneTime ? (
        <div className="grid gap-1 rounded-xl bg-muted/60 px-3 py-2 text-sm">
          <span className="font-medium">{firstWords("ONE_TIME")}</span>
          <span className="text-xs text-muted-foreground">
            {sourceText(create)}
          </span>
          {create.first.available ? null : create.first.reason ? (
            <span className="text-xs text-muted-foreground">
              {create.first.reason}
            </span>
          ) : null}
        </div>
      ) : (
        <div
          role="group"
          aria-label="What the proforma is for"
          className="grid gap-3"
        >
          <Choice
            chosen={purpose === "FIRST_PAYMENT"}
            disabled={!create.first.available || isLoading}
            title="First payment"
            hint={sourceText(create)}
            reason={create.first.reason}
            onChoose={() => setChosen("FIRST_PAYMENT")}
          />
          <Choice
            chosen={purpose === "LATER_PERIOD"}
            disabled={!create.later.available || isLoading}
            title={laterWords(create.billingInterval)}
            hint="You choose the first day"
            reason={create.later.reason}
            onChoose={() => setChosen("LATER_PERIOD")}
          />
        </div>
      )}

      {purpose === "LATER_PERIOD" && !oneTime ? (
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-start`}>Starts on</Label>
          <DatePicker
            id={`${uid}-start`}
            label="Starts on"
            value={startValue}
            required
            disabled={isLoading}
            invalid={Boolean(startError)}
            describedBy={startError ? `${uid}-start-error` : undefined}
            onChange={(day) => {
              setStart(day);
              setStartError("");
            }}
          />
          {startError ? (
            <p
              id={`${uid}-start-error`}
              role="alert"
              className="text-sm text-destructive"
            >
              {startError}
            </p>
          ) : null}
        </div>
      ) : null}

      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isLoading}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading || !canSubmit}>
          {isLoading ? "Creating…" : "Create"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Body({
  dealId,
  onClose,
  onCreated,
}: {
  dealId: string;
  onClose: () => void;
  onCreated: (proforma: ProformaDetail) => void;
}) {
  const { data, isLoading, isFetching, isError, refetch } =
    useListDealProformasQuery(dealId, { refetchOnMountOrArgChange: true });
  if (isLoading || (!data && !isError)) {
    return (
      <div className="grid gap-4" aria-busy="true" aria-label="Loading">
        <DialogHeader>
          <DialogTitle>Create proforma</DialogTitle>
          <DialogDescription>Checking what can be created…</DialogDescription>
        </DialogHeader>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="grid gap-4">
        <DialogHeader>
          <DialogTitle>Create proforma</DialogTitle>
        </DialogHeader>
        <Alert variant="destructive">
          <AlertDescription>
            Could not load what can be created. Try again.
          </AlertDescription>
        </Alert>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </DialogFooter>
      </div>
    );
  }
  if (!data.create.allowed) {
    return (
      <div className="grid gap-4">
        <DialogHeader>
          <DialogTitle>Create proforma</DialogTitle>
          <DialogDescription>
            {data.create.reason ?? "You can't create a proforma for this deal."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </div>
    );
  }
  return (
    <Form
      dealId={dealId}
      create={data.create}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}

/**
 * "Create proforma": the first payment, or a later month (quarter, year) with its start date.
 * Everything else (source, currency, lines, amounts) comes from the server. An unavailable choice is
 * disabled with its reason below. Stays mounted and is driven by `open`; each opening starts fresh.
 */
export function CreateProformaDialog({
  open,
  session,
  dealId,
  onClose,
  onExited,
  onCreated,
}: {
  open: boolean;
  session: number;
  dealId: string;
  onClose: () => void;
  onExited: () => void;
  onCreated: (proforma: ProformaDetail) => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <Body
          key={session}
          dealId={dealId}
          onClose={onClose}
          onCreated={onCreated}
        />
      </DialogContent>
    </Dialog>
  );
}
