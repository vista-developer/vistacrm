import { NotFoundException } from '@nestjs/common';
import type { DealsService } from '../deals/deals.service';
import type { QuotationDealFacts } from '../deals/deals.types';
import type { Prisma } from '../generated/prisma/client';
import type { AuthUser } from '../common/types/auth-user';
import { FULL, proformaScope, type FullRow } from './proforma-rows';

const MSG_NOT_FOUND = 'Proforma not found';

/**
 * Lock order of a write on a proforma (plan 20, 5.11): the deal, then every
 * proforma row of the deal by `createdAt, id`, then the full row in the
 * reader's PROFORMAS scope (404 when it is out of scope). A transaction takes
 * only the locks it needs, in this order.
 */
export function lockProformaById(
  tx: Prisma.TransactionClient,
  deals: Pick<DealsService, 'lockForQuotationWrite'>,
  user: Pick<AuthUser, 'companyId'> & Parameters<typeof proformaScope>[0],
  id: string,
): Promise<{ row: FullRow; deal: QuotationDealFacts }> {
  return lockProformaScoped(tx, deals, user.companyId, proformaScope(user), id);
}

/** The same lock for the system: the company only, no reader's scope. */
export function lockProformaForSystem(
  tx: Prisma.TransactionClient,
  deals: Pick<DealsService, 'lockForQuotationWrite'>,
  companyId: string,
  id: string,
): Promise<{ row: FullRow; deal: QuotationDealFacts }> {
  return lockProformaScoped(tx, deals, companyId, { companyId }, id);
}

export async function lockProformaScoped(
  tx: Prisma.TransactionClient,
  deals: Pick<DealsService, 'lockForQuotationWrite'>,
  companyId: string,
  scope: Prisma.ProformaInvoiceWhereInput,
  id: string,
): Promise<{ row: FullRow; deal: QuotationDealFacts }> {
  const probe = await tx.proformaInvoice.findFirst({
    where: { id, ...scope },
    select: { dealId: true },
  });
  if (!probe) throw new NotFoundException(MSG_NOT_FOUND);
  const deal = await deals.lockForQuotationWrite(tx, companyId, probe.dealId);
  if (deal === null) throw new NotFoundException(MSG_NOT_FOUND);
  await lockDealProformas(tx, companyId, probe.dealId);
  const row = await tx.proformaInvoice.findFirst({
    where: { id, ...scope },
    select: FULL,
  });
  if (!row) throw new NotFoundException(MSG_NOT_FOUND);
  return { row, deal };
}

/** Every proforma row of a deal, in the fixed order. The deal must be locked already. */
export async function lockDealProformas(
  tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
  companyId: string,
  dealId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT "id" FROM "ProformaInvoice"
    WHERE "dealId" = ${dealId}::uuid AND "companyId" = ${companyId}::uuid
    ORDER BY "createdAt", "id" FOR UPDATE`;
}
