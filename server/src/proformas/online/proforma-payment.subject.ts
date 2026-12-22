import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { hasPermission } from '../../common/authorization/has-permission';
import { isInScope } from '../../common/authorization/owner-scope';
import { companyDay } from '../../common/company-time';
import { DealsService } from '../../deals/deals.service';
import { money } from '../../document-html/format';
import { PermissionModule, type Prisma } from '../../generated/prisma/client';
import { NotificationsService } from '../../notifications/notifications.service';
import type {
  FirstPaymentMember,
  LockedSubject,
  PaidPayment,
  PaymentDb,
  PaymentSubject,
} from '../../online-payments/online-payments.types';
import { BillingMoneyRegistry } from '../../online-payments/billing-money.registry';
import { PaymentSubjectRegistry } from '../../online-payments/payment-subject.registry';
import { dateOnly } from '../../sales-documents/dates';
import { currencyDecimals } from '../../settings/currencies';
import { UsersService } from '../../users/users.service';
import { lockDealProformas } from '../proforma-lock';
import { linkWindowOpen } from './public-proforma-state';

const PROFORMAS = PermissionModule.PROFORMAS;

/**
 * A proforma as something that can be paid for (plan 20, 5.10). The only kind
 * that starts a payment. It says when a payment may start and, in the settling
 * transaction, tells the deal owner and the sender. It never moves the deal
 * (D2) and never touches the paid-by-hand columns.
 */
@Injectable()
export class ProformaPaymentSubject implements PaymentSubject, OnModuleInit {
  constructor(
    private readonly registry: PaymentSubjectRegistry,
    private readonly deals: DealsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly users: UsersService,
    private readonly billingMoney: BillingMoneyRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register('PROFORMA', this);
  }

  /** Lock order: the deal, the proforma rows by `createdAt, id`, then the active link row. */
  async lock(
    tx: Prisma.TransactionClient,
    companyId: string,
    proformaId: string,
  ): Promise<LockedSubject | null> {
    const probe = await tx.proformaInvoice.findFirst({
      where: { id: proformaId, companyId },
      select: { dealId: true },
    });
    if (probe === null) return null;
    const deal = await this.deals.lockForQuotationWrite(
      tx,
      companyId,
      probe.dealId,
    );
    if (deal === null) return null;
    await lockDealProformas(tx, companyId, probe.dealId);
    const row = await tx.proformaInvoice.findFirst({
      where: { id: proformaId, companyId },
      select: {
        number: true,
        status: true,
        purpose: true,
        dueOn: true,
        paidOn: true,
        total: true,
        currency: true,
        company: { select: { timezone: true } },
      },
    });
    if (row === null) return null;
    const links = await tx.$queryRaw<{ allowPayment: boolean }[]>`
      SELECT "allowPayment" FROM "ProformaLink"
      WHERE "proformaId" = ${proformaId}::uuid AND "revokedAt" IS NULL
      FOR SHARE`;
    // A cancelled proforma takes no money: a payment that still arrives carries an issue.
    const dealOpen =
      !deal.archived && deal.stageType !== 'LOST' && row.status !== 'CANCELLED';
    const today = companyDay(new Date(), row.company.timezone);
    // Money recorded on the period by hand closes the card page (plan 22, 5.5).
    const period = await this.billingMoney.periodMoney(tx, companyId, [
      proformaId,
    ]);
    return {
      payable:
        row.status === 'SENT' &&
        row.paidOn === null &&
        period.get(proformaId)?.anyPayment !== true &&
        dealOpen &&
        links.length === 1 &&
        links[0]?.allowPayment === true &&
        linkWindowOpen(dateOnly(row.dueOn), today),
      dealOpen,
      dealId: probe.dealId,
      firstPayment: row.purpose === 'FIRST_PAYMENT',
      settledByHand: row.paidOn !== null,
      amount: row.total,
      currency: row.currency,
      label: `Proforma invoice ${row.number}`,
      returnPath: '/p/return',
      paidMessage: 'This proforma is already paid',
    };
  }

  /** Every first-payment proforma of the deal, cancelled ones included. */
  async firstPayment(
    db: PaymentDb,
    companyId: string,
    dealId: string,
  ): Promise<FirstPaymentMember[]> {
    const rows = await db.proformaInvoice.findMany({
      where: { companyId, dealId, purpose: 'FIRST_PAYMENT' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, number: true, paidOn: true },
    });
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      paidByHandOn: row.paidOn === null ? null : dateOnly(row.paidOn),
    }));
  }

  async paid(
    tx: Prisma.TransactionClient,
    payment: PaidPayment,
  ): Promise<void> {
    const row = await tx.proformaInvoice.findFirst({
      where: { id: payment.subjectId, companyId: payment.companyId },
      select: {
        number: true,
        sentBy: { select: { id: true } },
        quotation: { select: { sentBy: { select: { id: true } } } },
        deal: { select: { title: true, ownerId: true } },
      },
    });
    if (row === null) return;
    const places = currencyDecimals(payment.currency) ?? 2;
    const receivedPlaces = currencyDecimals(payment.receivedCurrency) ?? 2;
    await this.audit.record(tx, { companyId: payment.companyId, id: null }, [
      {
        action: 'proforma.payment_received',
        entityId: payment.subjectId,
        after: {
          amount: payment.amount.toFixed(places),
          currency: payment.currency,
          receivedAmount: payment.receivedAmount.toFixed(receivedPlaces),
          receivedCurrency: payment.receivedCurrency,
          testMode: payment.testMode,
          issue: payment.issue,
        },
      },
    ]);
    const title =
      payment.issue === null
        ? `${payment.testMode ? 'Test: ' : ''}${row.number} was paid online`
        : `Check a payment for ${row.number}`;
    const body = `${row.deal.title}, ${money(payment.amount.toFixed(places), payment.currency)}`;
    // The sender is the quotation's when the system sent the proforma.
    const sender = row.sentBy?.id ?? row.quotation?.sentBy?.id ?? null;
    const ids = [...new Set([row.deal.ownerId, sender])].filter(
      (id): id is string => id !== null,
    );
    for (const id of ids) {
      if (
        !(await this.mayBeTold(tx, payment.companyId, id, row.deal.ownerId))
      ) {
        continue;
      }
      await this.notifications.create(
        {
          companyId: payment.companyId,
          userId: id,
          kind: 'PAYMENT_RECEIVED',
          title,
          body,
          link: `/proformas/${payment.subjectId}`,
          dedupeKey: `online-payment:${payment.id}`,
        },
        tx,
      );
    }
  }

  /**
   * Active, may see proformas, and has the deal owner in scope. Read in the
   * settling transaction; a failed lookup fails it, so the provider or the
   * timer tries again and the notice is not lost.
   */
  private async mayBeTold(
    tx: Prisma.TransactionClient,
    companyId: string,
    userId: string,
    ownerId: string,
  ): Promise<boolean> {
    const person = await this.users.recipientFor(companyId, userId, tx);
    return (
      person !== null &&
      person.isActive &&
      hasPermission(person.access, PROFORMAS, 'view') &&
      isInScope(person.access, PROFORMAS, ownerId)
    );
  }
}
