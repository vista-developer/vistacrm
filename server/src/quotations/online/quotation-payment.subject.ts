import {
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { hasPermission } from '../../common/authorization/has-permission';
import { isInScope } from '../../common/authorization/owner-scope';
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
import { PaymentSubjectRegistry } from '../../online-payments/payment-subject.registry';
import { currencyDecimals } from '../../settings/currencies';
import { UsersService } from '../../users/users.service';
import { lockSeriesById } from '../quotation-decision';

const QUOTATIONS = PermissionModule.QUOTATIONS;

/**
 * A quotation as something that payments were once made through (plan 20,
 * 5.10). It only settles now: a payment can no longer start here, but a
 * checkout that was open when feature 20 arrived is still recorded, with its
 * notice, and an old payment still blocks a second first payment. It never
 * moves the deal: money does not make a deal Won.
 */
@Injectable()
export class QuotationPaymentSubject implements PaymentSubject, OnModuleInit {
  constructor(
    private readonly registry: PaymentSubjectRegistry,
    private readonly deals: DealsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly users: UsersService,
  ) {}

  onModuleInit(): void {
    this.registry.register('QUOTATION', this);
  }

  /** Lock order: the deal, then the quotation rows by version. */
  async lock(
    tx: Prisma.TransactionClient,
    companyId: string,
    quotationId: string,
  ): Promise<LockedSubject | null> {
    let locked: Awaited<ReturnType<typeof lockSeriesById>>;
    try {
      locked = await lockSeriesById(tx, this.deals, companyId, quotationId, {});
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
    const { row, facts } = locked;
    const dealOpen = !facts.deal.archived && facts.deal.stageType === 'OPEN';
    return {
      // Never: a proforma is what the client pays now.
      payable: false,
      dealOpen,
      dealId: row.dealId,
      firstPayment: true,
      settledByHand: false,
      amount: row.total,
      currency: row.currency,
      label: `Quotation ${row.number} v${row.version}`,
      returnPath: '/q/return',
      paidMessage: 'This quotation is already paid',
    };
  }

  /**
   * The accepted quotation of the deal, and any other that has payments of
   * its own, so an old payment keeps blocking a second first payment.
   */
  async firstPayment(
    db: PaymentDb,
    companyId: string,
    dealId: string,
  ): Promise<FirstPaymentMember[]> {
    const rows = await db.quotation.findMany({
      where: {
        companyId,
        dealId,
        OR: [{ status: 'ACCEPTED' }, { onlinePayments: { some: {} } }],
      },
      orderBy: { version: 'asc' },
      select: { id: true, number: true },
    });
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      paidByHandOn: null,
    }));
  }

  async paid(
    tx: Prisma.TransactionClient,
    payment: PaidPayment,
  ): Promise<void> {
    const row = await tx.quotation.findFirst({
      where: { id: payment.subjectId, companyId: payment.companyId },
      select: {
        number: true,
        version: true,
        sentBy: { select: { id: true } },
        deal: { select: { title: true, ownerId: true } },
      },
    });
    if (row === null) return;
    const places = currencyDecimals(payment.currency) ?? 2;
    const receivedPlaces = currencyDecimals(payment.receivedCurrency) ?? 2;
    await this.audit.record(tx, { companyId: payment.companyId, id: null }, [
      {
        action: 'quotation.payment_received',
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
        ? `${payment.testMode ? 'Test: ' : ''}${row.number} v${row.version} was paid online`
        : `Check a payment for ${row.number}`;
    const body = `${row.deal.title}, ${money(payment.amount.toFixed(places), payment.currency)}`;
    const ids = [...new Set([row.deal.ownerId, row.sentBy?.id ?? null])].filter(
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
          link: `/quotations/${payment.subjectId}`,
          dedupeKey: `online-payment:${payment.id}`,
        },
        tx,
      );
    }
  }

  /**
   * Active, may see quotations, and has the deal owner in scope. Read in the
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
      hasPermission(person.access, QUOTATIONS, 'view') &&
      isInScope(person.access, QUOTATIONS, ownerId)
    );
  }
}
