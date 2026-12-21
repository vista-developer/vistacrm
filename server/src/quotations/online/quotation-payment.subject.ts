import {
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { hasPermission } from '../../common/authorization/has-permission';
import { isInScope } from '../../common/authorization/owner-scope';
import { QUOTATION_LINK_DAYS_AFTER_ACCEPT } from '../../common/constants';
import { DealsService } from '../../deals/deals.service';
import { money } from '../../document-html/format';
import { PermissionModule, type Prisma } from '../../generated/prisma/client';
import { NotificationsService } from '../../notifications/notifications.service';
import type {
  LockedSubject,
  PaidPayment,
  PaymentSubject,
} from '../../online-payments/online-payments.types';
import { PaymentSubjectRegistry } from '../../online-payments/payment-subject.registry';
import { currencyDecimals } from '../../settings/currencies';
import { UsersService } from '../../users/users.service';
import { lockSeriesById } from '../quotation-decision';

const QUOTATIONS = PermissionModule.QUOTATIONS;
const DAY_MS = 86_400_000;

/**
 * A quotation as something that can be paid for (plan 19b, 5.2). Registers
 * itself with the payments module, which never reads quotation tables. It
 * says when a payment may start and, in the settling transaction, tells the
 * deal owner and the sender. It never moves the deal: money does not make a
 * deal Won (plan 19b, 5.9).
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

  /** Lock order: the deal, the quotation rows by version, then the active link row. */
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
    const links = await tx.$queryRaw<{ allowPayment: boolean }[]>`
      SELECT "allowPayment" FROM "QuotationLink"
      WHERE "quotationId" = ${quotationId}::uuid AND "revokedAt" IS NULL
      FOR SHARE`;
    const { row, facts } = locked;
    const dealOpen = !facts.deal.archived && facts.deal.stageType === 'OPEN';
    const within =
      row.decidedAt !== null &&
      Date.now() - row.decidedAt.getTime() <=
        QUOTATION_LINK_DAYS_AFTER_ACCEPT * DAY_MS;
    return {
      payable:
        row.status === 'ACCEPTED' &&
        within &&
        dealOpen &&
        links.length === 1 &&
        links[0]?.allowPayment === true,
      dealOpen,
      amount: row.total,
      currency: row.currency,
      label: `Quotation ${row.number} v${row.version}`,
      returnPath: '/q/return',
      paidMessage: 'This quotation is already paid',
    };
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
