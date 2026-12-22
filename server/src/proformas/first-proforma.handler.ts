import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import { companyDay } from '../common/company-time';
import { describeError } from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule, type Prisma } from '../generated/prisma/client';
import { OnlinePaymentsService } from '../online-payments/online-payments.service';
import { PrismaService } from '../prisma/prisma.service';
import { dateOnly } from '../sales-documents/dates';
import {
  FirstProformaRegistry,
  type FirstPaymentStaffView,
  type FirstProformaHandler,
  type PublicNextStep,
} from '../sales-documents/first-proforma.registry';
import { AutoProformaService } from './auto-proforma.service';
import { autoView } from './auto-proforma-rules';
import { ProformaLinksService } from './online/proforma-links.service';
import { linkWindowOpen } from './online/public-proforma-state';
import { NO_MONEY, stateOf } from './proforma-rows';
import { ProformaViewService } from './proforma-view.service';

const PROFORMAS = PermissionModule.PROFORMAS;

type OpenProforma = {
  number: string;
  dueOn: string;
  allowPayment: boolean;
  linkId: string;
  total: Prisma.Decimal;
  currency: string;
};

/**
 * The proformas side of the port the quotations module calls (plan 20, 5.1,
 * 5.8 and 5.9). It registers itself when the module starts, so quotations
 * never import proformas.
 */
@Injectable()
export class FirstProformaHandlerService
  implements FirstProformaHandler, OnModuleInit
{
  private readonly logger = new Logger(FirstProformaHandlerService.name);

  constructor(
    private readonly registry: FirstProformaRegistry,
    private readonly prisma: PrismaService,
    private readonly job: AutoProformaService,
    private readonly payments: OnlinePaymentsService,
    private readonly links: ProformaLinksService,
    private readonly view: ProformaViewService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  requestWithin(
    tx: Prisma.TransactionClient,
    input: { companyId: string; dealId: string; quotationId: string },
  ): Promise<void> {
    return this.job.requestWithin(tx, input);
  }

  kick(quotationId: string): void {
    this.job.kick(quotationId);
  }

  async publicStep(input: {
    companyId: string;
    dealId: string;
    quotationId: string;
    total: Prisma.Decimal;
    dealOpen: boolean;
    timezone: string;
  }): Promise<PublicNextStep> {
    const { companyId, dealId, quotationId, timezone } = input;
    // Side by side: this answers the page the client lands on after accepting.
    const [state, open, job] = await Promise.all([
      this.payments.firstPaymentState(this.prisma, companyId, dealId),
      this.openProforma(companyId, dealId, quotationId, timezone),
      this.prisma.autoProforma.findFirst({
        where: { quotationId, companyId },
        select: { status: true },
      }),
    ]);
    if (state.state === 'PAID') {
      const paidOn =
        state.paidByHandOn ??
        (state.paidAt === null ? null : companyDay(state.paidAt, timezone));
      return { state: 'PAID', testMode: state.testMode, paidOn };
    }
    if (state.state === 'PROCESSING') {
      return { state: 'PROCESSING', testMode: state.testMode };
    }
    if (!input.total.gt(0) || !input.dealOpen) return { state: 'NONE' };
    if (open !== null) {
      return {
        state: 'READY',
        number: open.number,
        dueOn: open.dueOn,
        canPayOnline:
          open.allowPayment && this.payments.canPay(open.total, open.currency),
        testMode: this.payments.mode === 'TEST',
      };
    }
    return job?.status === 'PENDING'
      ? { state: 'PREPARING' }
      : { state: 'CONTACT' };
  }

  async publicUrl(input: {
    companyId: string;
    dealId: string;
    quotationId: string;
  }): Promise<string | null> {
    // Cases 1 to 4 of 5.9 again: an address only when the page would show READY.
    const timezone = await this.timezoneOf(input.companyId);
    const state = await this.payments.firstPaymentState(
      this.prisma,
      input.companyId,
      input.dealId,
    );
    if (state.state !== 'NONE') return null;
    const deal = await this.prisma.deal.findFirst({
      where: { id: input.dealId, companyId: input.companyId },
      select: { archivedAt: true, stage: { select: { type: true } } },
    });
    if (
      deal === null ||
      deal.archivedAt !== null ||
      deal.stage.type === 'LOST'
    ) {
      return null;
    }
    const open = await this.openProforma(
      input.companyId,
      input.dealId,
      input.quotationId,
      timezone,
    );
    return open === null || !open.total.gt(0)
      ? null
      : this.links.urlOf(open.linkId);
  }

  async staffView(
    user: AuthUser,
    input: { dealId: string; quotationId: string; dealOwnerId: string },
  ): Promise<FirstPaymentStaffView | null> {
    try {
      const [live, job] = await Promise.all([
        this.prisma.proformaInvoice.findFirst({
          where: {
            companyId: user.companyId,
            dealId: input.dealId,
            purpose: 'FIRST_PAYMENT',
            status: { in: ['DRAFT', 'SENT'] },
          },
          select: {
            id: true,
            number: true,
            status: true,
            dueOn: true,
            paidOn: true,
            purpose: true,
            quotationId: true,
          },
        }),
        this.prisma.autoProforma.findFirst({
          where: { quotationId: input.quotationId, companyId: user.companyId },
          select: {
            status: true,
            reason: true,
            emailedAt: true,
            proformaId: true,
          },
        }),
      ]);
      let proforma: FirstPaymentStaffView['proforma'] = null;
      if (live !== null) {
        const money = await this.view.moneyFor(user.companyId, [live]);
        const read = money.get(live.id);
        const today = companyDay(new Date(), user.company.timezone);
        const mayOpen =
          hasPermission(user, PROFORMAS, 'view') &&
          isInScope(user, PROFORMAS, input.dealOwnerId);
        proforma = {
          id: mayOpen ? live.id : null,
          number: live.number,
          state: stateOf(live, read?.money ?? NO_MONEY, today),
          testMode: read?.testMode ?? false,
        };
      }
      return {
        proforma,
        automatic:
          job === null
            ? null
            : autoView(job, { hasDraft: live?.status === 'DRAFT' }),
      };
    } catch (error) {
      this.logger.error(`[first-proforma:staffView] ${describeError(error)}`);
      return null;
    }
  }

  /** Case 4 of 5.9: made from this quotation, sent, an active link inside its window. */
  private async openProforma(
    companyId: string,
    dealId: string,
    quotationId: string,
    timezone: string,
  ): Promise<OpenProforma | null> {
    const row = await this.prisma.proformaInvoice.findFirst({
      where: {
        companyId,
        dealId,
        quotationId,
        purpose: 'FIRST_PAYMENT',
        status: 'SENT',
      },
      select: {
        number: true,
        dueOn: true,
        total: true,
        currency: true,
        links: {
          where: { revokedAt: null },
          take: 1,
          select: { id: true, allowPayment: true },
        },
      },
    });
    const link = row?.links[0];
    if (row === null || link === undefined) return null;
    const dueOn = dateOnly(row.dueOn);
    if (!linkWindowOpen(dueOn, companyDay(new Date(), timezone))) return null;
    return {
      number: row.number,
      dueOn,
      allowPayment: link.allowPayment,
      linkId: link.id,
      total: row.total,
      currency: row.currency,
    };
  }

  private async timezoneOf(companyId: string): Promise<string> {
    const company = await this.prisma.company.findUniqueOrThrow({
      where: { id: companyId },
      select: { timezone: true },
    });
    return company.timezone;
  }
}
