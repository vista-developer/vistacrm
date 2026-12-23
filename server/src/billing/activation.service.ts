import { Injectable, Logger } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { AuditService } from '../audit/audit.service';
import { ClientServicesService } from '../client-services/client-services.service';
import { DealsService } from '../deals/deals.service';
import type { Prisma } from '../generated/prisma/client';

export type ActivationActor = { companyId: string; id: string | null };

/**
 * The first money of a setup makes the client active (plan 22, 5.2): the
 * engagement goes PENDING to ACTIVE, the company becomes an active client and
 * the deal is won, all in the payment's own transaction. The caller holds the
 * deal lock, the company lock and the engagement lock (in that order), so two
 * payments, a webhook and a retry run one after the other; the second finds
 * the engagement ACTIVE, writes nothing, and the deal gets exactly one Won row.
 */
@Injectable()
export class ActivationService {
  private readonly logger = new Logger(ActivationService.name);

  constructor(
    private readonly audit: AuditService,
    private readonly accounts: AccountsService,
    private readonly deals: DealsService,
    private readonly clientServices: ClientServicesService,
  ) {}

  /** True when this call activated the engagement. */
  async activateWithin(
    tx: Prisma.TransactionClient,
    actor: ActivationActor,
    engagementId: string,
    paymentId: string,
  ): Promise<boolean> {
    const at = new Date();
    const written = await tx.engagement.updateMany({
      where: {
        id: engagementId,
        companyId: actor.companyId,
        status: 'PENDING',
      },
      data: { status: 'ACTIVE', activatedAt: at },
    });
    if (written.count !== 1) return false;
    const engagement = await tx.engagement.findFirst({
      where: { id: engagementId, companyId: actor.companyId },
      select: { accountId: true, dealId: true },
    });
    if (engagement === null) return false;
    await this.accounts.becomeClientWithin(
      tx,
      actor.companyId,
      actor.id,
      engagement.accountId,
    );
    await this.deals.winByPaymentWithin(
      tx,
      actor.companyId,
      actor.id,
      engagement.dealId,
    );
    // The services chosen at setup start with the money (plan 24, 5.4); work is made after the commit.
    await this.clientServices.startWithin(tx, actor.companyId, engagementId);
    await this.audit.record(tx, actor, [
      {
        action: 'engagement.activated',
        entityId: engagementId,
        after: { activatedAt: at.toISOString(), paymentId },
      },
    ]);
    this.logger.log(
      `[billing:activate] actor=${actor.id ?? 'system'} engagement=${engagementId}`,
    );
    return true;
  }
}
