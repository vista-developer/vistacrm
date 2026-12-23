"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { skipToken } from "@reduxjs/toolkit/query";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, FileAttachmentIcon, Invoice01Icon } from "@hugeicons/core-free-icons";
import { AttachTaxInvoiceDialog } from "@/components/billing/AttachTaxInvoiceDialog";
import { BillingCycleStatusBadge } from "@/components/billing/BillingCycleStatusBadge";
import { ClientEmailList } from "@/components/billing/ClientEmailList";
import { PaymentRow } from "@/components/billing/PaymentRow";
import { RecordPaymentDialog } from "@/components/billing/RecordPaymentDialog";
import { SendTaxInvoiceDialog } from "@/components/billing/SendTaxInvoiceDialog";
import { TaxInvoiceRow } from "@/components/billing/TaxInvoiceRow";
import { VoidPaymentDialog } from "@/components/billing/VoidPaymentDialog";
import { VoidTaxInvoiceDialog } from "@/components/billing/VoidTaxInvoiceDialog";
import { VatSplitLine } from "@/components/catalog/VatSplitLine";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { Detail } from "@/components/common/DetailFields";
import { MoneyValue } from "@/components/common/MoneyValue";
import { ProformaStatusBadge } from "@/components/proformas/ProformaStatusBadge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useBillingDownload } from "@/hooks/useBillingDownload";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { usePermission } from "@/hooks/usePermission";
import { usePollWhileVisible } from "@/hooks/usePollWhileVisible";
import { isApiError } from "@/lib/api-error";
import { periodText } from "@/lib/billing";
import { shortDay } from "@/lib/engagements";
import { useGetBillingCycleQuery } from "@/store/api/billingApi";
import { useListReminderRulesQuery } from "@/store/api/remindersApi";
import { useCreateProformaMutation } from "@/store/api/proformasApi";
import type { PaymentView, TaxInvoiceView } from "@/types";

const POLL_MS = 5_000;
const POLL_LIMIT_MS = 120_000;
/** The automatic later-period proforma is made within about a minute; look every 10 seconds. */
const AUTOMATIC_POLL_MS = 10_000;

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="grid gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Body({ cycleId }: { cycleId: string }) {
  const router = useRouter();
  const { data, error, isLoading, isFetching, refetch } =
    useGetBillingCycleQuery(cycleId);
  const downloads = useBillingDownload();
  const record = useExitableDialog<true>();
  const attach = useExitableDialog<true>();
  const removePayment = useExitableDialog<PaymentView>();
  const email = useExitableDialog<TaxInvoiceView>();
  const removeInvoice = useExitableDialog<TaxInvoiceView>();
  const [createProforma, { isLoading: creating }] = useCreateProformaMutation();

  // A card payment settles without a click here: look again while the proforma is processing.
  const processing = data?.proforma?.state === "PROCESSING";
  usePollWhileVisible({
    active: Boolean(processing),
    intervalMs: POLL_MS,
    limitMs: POLL_LIMIT_MS,
    onTick: () => void refetch(),
  });

  // The automatic proforma for this period is on its way: look again until it is done.
  usePollWhileVisible({
    active: data?.automaticProforma?.status === "PENDING",
    intervalMs: AUTOMATIC_POLL_MS,
    limitMs: POLL_LIMIT_MS,
    onTick: () => void refetch(),
  });

  // Only people who may open Reminders can tell whether the client schedule is "every day".
  const canSeeReminders = usePermission("REMINDERS", "view");
  const { data: paymentRules } = useListReminderRulesQuery(
    canSeeReminders ? { subject: "PAYMENT_DUE" } : skipToken,
  );
  const everyDay = Boolean(
    paymentRules?.items.some(
      (rule) => rule.isClientSchedule && rule.isActive && rule.timing === "DAILY",
    ),
  );

  const { hide: hideRecord } = record;
  const { hide: hideAttach } = attach;
  const { hide: hideRemovePayment } = removePayment;
  const { hide: hideEmail } = email;
  const { hide: hideRemoveInvoice } = removeInvoice;
  useEffect(
    () => () => {
      hideRecord();
      hideAttach();
      hideRemovePayment();
      hideEmail();
      hideRemoveInvoice();
    },
    [hideRecord, hideAttach, hideRemovePayment, hideEmail, hideRemoveInvoice],
  );

  if (isLoading) {
    return (
      <div aria-busy="true" aria-label="Loading period" className="grid gap-3 p-4">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (!data) {
    const gone = isApiError(error) && (error.status === 404 || error.status === 400);
    return (
      <div className="grid justify-items-start gap-3 p-4">
        <Alert variant="destructive">
          <AlertDescription>
            {gone
              ? "This period is no longer available."
              : "The period could not be loaded."}
          </AlertDescription>
        </Alert>
        {gone ? null : (
          <Button
            type="button"
            variant="outline"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        )}
      </div>
    );
  }

  const cycle = data;
  const live = cycle.payments.filter((p) => !p.voided).length > 0;
  const open = cycle.status === "UNPAID" || cycle.status === "PARTIAL";
  // A proforma that was never sent (or was cancelled) leaves nothing to remind the client about.
  const noProforma =
    open &&
    (cycle.proforma === null ||
      cycle.proforma.state === "DRAFT" ||
      cycle.proforma.state === "CANCELLED");

  async function makeProforma() {
    try {
      const created = await createProforma({
        dealId: cycle.deal.id,
        body: { purpose: "LATER_PERIOD", periodStart: cycle.periodStart },
      }).unwrap();
      toast.success("Proforma created", {
        action: {
          label: "Open",
          onClick: () => router.push(`/proformas/${created.id}`),
        },
      });
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? failure.message
          : "Could not create the proforma. Try again.",
      );
    }
  }

  return (
    <div className="grid min-w-0 gap-5 overflow-y-auto p-4 pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <BillingCycleStatusBadge status={cycle.status} overdue={cycle.overdue} />
        {cycle.engagement.status === "PENDING" ? (
          <span className="text-xs text-muted-foreground">
            Client waiting for first payment
          </span>
        ) : null}
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
        <Detail label="Client">
          <Link
            href={`/clients/${cycle.client.id}`}
            className="underline-offset-4 hover:underline wrap-anywhere"
          >
            {cycle.client.name}
          </Link>
        </Detail>
        <Detail label="Deal">
          <Link
            href={`/deals/${cycle.deal.id}`}
            className="underline-offset-4 hover:underline wrap-anywhere"
          >
            {cycle.deal.title}
          </Link>
        </Detail>
        <Detail label="Period">
          {periodText(cycle.periodStart, cycle.periodEnd)}
        </Detail>
        <Detail label="Due on">
          <time dateTime={cycle.dueDate}>{shortDay(cycle.dueDate)}</time>
        </Detail>
        <Detail label="Amount">
          <MoneyValue amount={cycle.amount} currency={cycle.currency} interval="ONE_TIME" />
          <VatSplitLine
            live={false}
            split={{
              net: cycle.netAmount,
              vat: cycle.vatAmount,
              total: cycle.amount,
            }}
            rate={null}
            currency={cycle.currency}
          />
        </Detail>
        <Detail label="Still to pay">
          <MoneyValue
            amount={cycle.outstanding}
            currency={cycle.currency}
            interval="ONE_TIME"
          />
          <span className="block text-xs text-muted-foreground">
            <MoneyValue
              amount={cycle.paidAmount}
              currency={cycle.currency}
              interval="ONE_TIME"
            />{" "}
            paid
          </span>
        </Detail>
      </dl>

      {cycle.reminderDueDate !== cycle.dueDate ? (
        <p className="-mt-3 text-xs text-muted-foreground">
          Reminders count from{" "}
          <time dateTime={cycle.reminderDueDate}>
            {shortDay(cycle.reminderDueDate)}
          </time>
          , the due date of its proforma.
        </p>
      ) : null}

      {cycle.actions.recordPayment ||
      cycle.actions.attachTaxInvoice ||
      cycle.actions.createProforma ? (
        <div className="flex flex-wrap gap-2">
          {cycle.actions.recordPayment ? (
            <PermissionGate module="BILLING" action="create">
              <Button type="button" onClick={() => record.show(true)}>
                <HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
                Record payment
              </Button>
            </PermissionGate>
          ) : null}
          {cycle.actions.attachTaxInvoice ? (
            <PermissionGate module="BILLING" action="create">
              <Button type="button" variant="outline" onClick={() => attach.show(true)}>
                <HugeiconsIcon
                  icon={FileAttachmentIcon}
                  strokeWidth={2}
                  data-icon="inline-start"
                />
                Attach tax invoice
              </Button>
            </PermissionGate>
          ) : null}
          {cycle.actions.createProforma ? (
            <PermissionGate module="PROFORMAS" action="create">
              <Button
                type="button"
                variant="outline"
                disabled={creating}
                onClick={() => void makeProforma()}
              >
                <HugeiconsIcon icon={Invoice01Icon} strokeWidth={2} data-icon="inline-start" />
                {creating ? "Creating…" : "Create proforma"}
              </Button>
            </PermissionGate>
          ) : null}
        </div>
      ) : null}

      {cycle.proformaDiffers ? (
        <Alert>
          <AlertDescription>
            Proforma {cycle.proformaDiffers.number} asks for a different amount.
          </AlertDescription>
        </Alert>
      ) : null}

      <Section title="Proforma">
        {cycle.proforma ? (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            {cycle.proforma.id ? (
              <Link
                href={`/proformas/${cycle.proforma.id}`}
                className="tabular-nums underline-offset-4 hover:underline"
              >
                {cycle.proforma.number}
              </Link>
            ) : (
              <span className="tabular-nums">{cycle.proforma.number}</span>
            )}
            <ProformaStatusBadge state={cycle.proforma.state} />
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">No proforma yet.</p>
        )}
        {cycle.proformaBlocksCard ? (
          <p className="text-xs text-muted-foreground">
            This period has a payment, so its proforma no longer takes card
            payments.
          </p>
        ) : null}
      </Section>

      <Section title="Emails to the client">
        <ClientEmailList
          rows={cycle.clientEmails}
          automatic={cycle.automaticProforma}
          everyDay={everyDay}
          noProforma={noProforma}
        />
      </Section>

      <Section title="Payments">
        {cycle.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {cycle.payments.map((payment) => (
              <PaymentRow
                key={payment.id}
                payment={payment}
                canRemove={cycle.actions.voidItems}
                downloading={downloads.busyId === payment.id}
                onRemove={(p) => removePayment.show(p)}
                onDownloadProof={(p) =>
                  void downloads.downloadProof(p.id, p.proofFileName ?? "proof")
                }
              />
            ))}
          </ul>
        )}
      </Section>

      <Section title="Tax invoices">
        {cycle.taxInvoiceList.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No tax invoice attached.
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {cycle.taxInvoiceList.map((invoice) => (
              <TaxInvoiceRow
                key={invoice.id}
                invoice={invoice}
                actions={cycle.actions}
                downloading={downloads.busyId === invoice.id}
                onDownload={(i) =>
                  void downloads.downloadTaxInvoice(i.id, i.fileName)
                }
                onEmail={(i) => email.show(i)}
                onRemove={(i) => removeInvoice.show(i)}
              />
            ))}
          </ul>
        )}
      </Section>

      <RecordPaymentDialog
        open={record.open}
        session={record.session}
        cycle={record.value ? cycle : null}
        onClose={record.hide}
        onExited={record.clear}
      />
      <AttachTaxInvoiceDialog
        open={attach.open}
        session={attach.session}
        cycle={attach.value ? cycle : null}
        onClose={attach.hide}
        onExited={attach.clear}
      />
      <VoidPaymentDialog
        open={removePayment.open}
        session={removePayment.session}
        payment={removePayment.value}
        clientStays={cycle.sequence === 1 && live}
        onClose={removePayment.hide}
        onExited={removePayment.clear}
      />
      <SendTaxInvoiceDialog
        open={email.open}
        session={email.session}
        cycleId={cycle.id}
        accountName={cycle.client.name}
        invoice={email.value}
        onClose={email.hide}
        onExited={email.clear}
        onDownload={(i) => void downloads.downloadTaxInvoice(i.id, i.fileName)}
      />
      <VoidTaxInvoiceDialog
        open={removeInvoice.open}
        session={removeInvoice.session}
        cycleId={cycle.id}
        invoice={removeInvoice.value}
        onClose={removeInvoice.hide}
        onExited={removeInvoice.clear}
      />
    </div>
  );
}

/**
 * The period sheet: client, deal, dates, amounts, the proforma, payments and tax invoices, with the
 * actions the server allows (`actions`). Opens from a row of the Billing list or a client's Billing tab.
 */
export function BillingCycleSheet({
  cycleId,
  onClose,
}: {
  /** The open period, or null when closed. */
  cycleId: string | null;
  onClose: () => void;
}) {
  const { data } = useGetBillingCycleQuery(cycleId ?? skipToken);
  return (
    <Sheet
      open={cycleId !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-xl motion-reduce:transition-none motion-reduce:duration-0">
        <SheetHeader className="pe-12">
          <SheetTitle>
            {data ? periodText(data.periodStart, data.periodEnd) : "Billing period"}
          </SheetTitle>
          <SheetDescription>
            {data ? data.client.name : "Payments and tax invoices for this period."}
          </SheetDescription>
        </SheetHeader>
        {cycleId ? <Body key={cycleId} cycleId={cycleId} /> : null}
      </SheetContent>
    </Sheet>
  );
}
