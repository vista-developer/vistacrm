"use client";

import { useEffect } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon, Edit02Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { CancelSetupDialog } from "@/components/billing/CancelSetupDialog";
import { BillingCycleStatusBadge } from "@/components/billing/BillingCycleStatusBadge";
import { EngagementStatusBadge } from "@/components/billing/EngagementStatusBadge";
import { OnboardingWizard } from "@/components/billing/OnboardingWizard";
import { Detail, NotSet } from "@/components/common/DetailFields";
import { MoneyValue } from "@/components/common/MoneyValue";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { ProformaStatusBadge } from "@/components/proformas/ProformaStatusBadge";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { BILLING_INTERVAL_LABEL } from "@/lib/deals";
import { differentAmountText, shortDay } from "@/lib/engagements";
import { formatMoney } from "@/lib/money";
import { CLIENT_SERVICE_STATUS_LABEL } from "@/lib/service-work";
import type { EngagementDetail } from "@/types";

/**
 * One client setup on one surface: status, billing, the first period and its proforma, the services,
 * who gets the bills, and Change setup / Cancel setup (per `actions`). UX only: the server decides.
 */
export function EngagementPanel({
  engagement,
  onOpenBilling,
}: {
  engagement: EngagementDetail;
  /** Switches the client page to its Billing tab. */
  onOpenBilling?: () => void;
}) {
  const { actions, firstCycle: cycle } = engagement;
  const recurring = engagement.billingInterval !== "ONE_TIME";
  const change = useExitableDialog<true>();
  const cancel = useExitableDialog<EngagementDetail>();
  const { hide: hideChange } = change;
  const { hide: hideCancel } = cancel;
  useEffect(
    () => () => {
      hideChange();
      hideCancel();
    },
    [hideChange, hideCancel],
  );

  const differs = engagement.firstProformaDiffers?.number ?? null;
  const received = engagement.firstPaymentReceived;
  const pending = engagement.status === "PENDING";

  return (
    <ContentSurface
      aria-label={`Setup for ${engagement.deal.title}`}
      className="grid min-w-0 gap-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-2">
          <EngagementStatusBadge status={engagement.status} />
          {engagement.activatedAt ? (
            <p className="text-xs text-muted-foreground">
              Active since{" "}
              <time dateTime={engagement.activatedAt}>
                {shortDay(engagement.activatedAt.slice(0, 10))}
              </time>
            </p>
          ) : null}
          <p className="text-lg font-semibold tracking-tight">
            {recurring ? null : <span>One-time </span>}
            <MoneyValue
              amount={engagement.amount}
              currency={engagement.currency}
              interval={engagement.billingInterval}
              vatMode="INCLUDED"
            />
          </p>
        </div>
        {onOpenBilling || (pending && (actions.edit || actions.cancel)) ? (
          <div className="flex flex-wrap gap-2">
            {onOpenBilling ? (
              <Button type="button" variant="outline" onClick={onOpenBilling}>
                Open billing
              </Button>
            ) : null}
            {pending && actions.edit ? (
              <PermissionGate module="BILLING" action="edit">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => change.show(true)}
                >
                  <HugeiconsIcon
                    icon={Edit02Icon}
                    strokeWidth={2}
                    data-icon="inline-start"
                  />
                  Change setup
                </Button>
              </PermissionGate>
            ) : null}
            {pending && actions.cancel ? (
              <PermissionGate module="BILLING" action="delete">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => cancel.show(engagement)}
                >
                  Cancel setup
                </Button>
              </PermissionGate>
            ) : null}
          </div>
        ) : null}
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
        <Detail label="Billing">
          {BILLING_INTERVAL_LABEL[engagement.billingInterval]}
        </Detail>
        <Detail label="Starts">
          <time dateTime={engagement.startDate}>
            {shortDay(engagement.startDate)}
          </time>
        </Detail>
        <Detail label="Ends">
          {engagement.endDate ? (
            <time dateTime={engagement.endDate}>
              {shortDay(engagement.endDate)}
            </time>
          ) : recurring ? (
            <span className="text-muted-foreground">Until stopped</span>
          ) : (
            <span className="text-muted-foreground">No end date</span>
          )}
        </Detail>
        <Detail label="Deal">
          <Link
            href={`/deals/${engagement.deal.id}`}
            className="underline-offset-4 hover:underline wrap-anywhere"
          >
            {engagement.deal.title}
          </Link>
          {engagement.quotation ? (
            <span className="block text-xs text-muted-foreground">
              <Link
                href={`/quotations/${engagement.quotation.id}?from=deal`}
                className="underline-offset-4 hover:underline"
              >
                {engagement.quotation.number}
              </Link>{" "}
              v{engagement.quotation.version}
            </span>
          ) : null}
        </Detail>
      </dl>

      <section aria-label="First period" className="grid gap-3">
        <h3 className="text-sm font-medium">First period</h3>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
          <Detail label="Period">
            {cycle.periodEnd ? (
              <span>
                {shortDay(cycle.periodStart)} to {shortDay(cycle.periodEnd)}
              </span>
            ) : (
              <span>One-time</span>
            )}
          </Detail>
          <Detail label="Due on">
            <time dateTime={cycle.dueDate}>{shortDay(cycle.dueDate)}</time>
          </Detail>
          <Detail label="Amount">
            <span className="tabular-nums">
              {formatMoney(cycle.amount, engagement.currency)}
            </span>
            <span className="block text-xs text-muted-foreground">
            </span>
            <span className="mt-1 block">
              <BillingCycleStatusBadge status={cycle.status} />
            </span>
            {cycle.status === "PARTIAL" ? (
              <span className="block text-xs text-muted-foreground tabular-nums">
                {formatMoney(cycle.paidAmount, engagement.currency)} paid
              </span>
            ) : null}
          </Detail>
          <Detail label="Proforma">
            {cycle.proforma ? (
              <span className="flex flex-wrap items-center gap-2">
                {cycle.proforma.id ? (
                  <Link
                    href={`/proformas/${cycle.proforma.id}?from=deal`}
                    className="underline-offset-4 hover:underline"
                  >
                    {cycle.proforma.number}
                  </Link>
                ) : (
                  <span>{cycle.proforma.number}</span>
                )}
                <ProformaStatusBadge state={cycle.proforma.state} />
              </span>
            ) : (
              <span className="text-muted-foreground">No proforma yet</span>
            )}
          </Detail>
        </dl>
        {differs ? (
          <Alert>
            <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
            <AlertDescription>{differentAmountText(differs)}</AlertDescription>
          </Alert>
        ) : null}
        {received ? (
          <Alert>
            <AlertDescription>
              {received.on
                ? `First payment received on ${shortDay(received.on)}.`
                : "First payment received."}
            </AlertDescription>
          </Alert>
        ) : null}
      </section>

      <section aria-label="Services" className="grid gap-2">
        <h3 className="text-sm font-medium">Services</h3>
        {engagement.services.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No services chosen yet.
          </p>
        ) : (
          <ul className="grid gap-1.5 text-sm">
            {engagement.services.map((service) => (
              <li
                key={service.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5"
              >
                <span className="font-medium wrap-anywhere">
                  {service.name}
                </span>
                <span className="text-muted-foreground">
                  {BILLING_INTERVAL_LABEL[service.frequency]} ·{" "}
                  {service.assignee ? service.assignee.name : "Not assigned"}
                  {service.status === "ACTIVE"
                    ? null
                    : ` · ${CLIENT_SERVICE_STATUS_LABEL[service.status]}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Bills go to" className="grid gap-2">
        <h3 className="text-sm font-medium">Bills go to</h3>
        {engagement.billingContacts.length === 0 &&
        engagement.hiddenBillingContacts === 0 ? (
          <NotSet />
        ) : (
          <ul className="grid gap-1 text-sm">
            {engagement.billingContacts.map((contact) => (
              <li key={contact.id} className="wrap-anywhere">
                <span className="font-medium">{contact.name}</span>{" "}
                <span className="text-muted-foreground">
                  {contact.email ?? "No email"}
                </span>
              </li>
            ))}
            {engagement.hiddenBillingContacts > 0 ? (
              <li className="text-muted-foreground">
                {engagement.hiddenBillingContacts} more you cannot see
              </li>
            ) : null}
          </ul>
        )}
      </section>

      <OnboardingWizard
        open={change.open}
        session={change.session}
        openedAt={change.openedAt}
        dealId={engagement.deal.id}
        engagement={change.value ? engagement : null}
        onClose={change.hide}
        onExited={change.clear}
      />
      <CancelSetupDialog
        open={cancel.open}
        engagement={cancel.value}
        onClose={cancel.hide}
        onExited={cancel.clear}
      />
    </ContentSurface>
  );
}
