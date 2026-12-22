/**
 * Accepting a quotation, for a signed-in person and for the client on the
 * public page (plan 19b, 5.5), and the lock both take first. No email, no
 * file and no PDF here: the caller does those before or after its transaction.
 */
import { NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { DealsService } from '../deals/deals.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { Prisma } from '../generated/prisma/client';
import type { QuotationDealFacts } from '../deals/deals.types';
import { factsOf, FULL, type FullRow } from './quotation-rows';
import type { QuotationFacts } from './quotation-status';

const MSG_NOT_FOUND = 'Quotation not found';

/**
 * Lock order everywhere: the deal, then every quotation row of the deal by
 * version, then the full row. `scope` narrows who may see it (the staff
 * routes pass the reader's QUOTATIONS scope; the public routes pass none,
 * because the verified link already names the one quotation).
 */
export async function lockSeriesById(
  tx: Prisma.TransactionClient,
  deals: Pick<DealsService, 'lockForQuotationWrite'>,
  companyId: string,
  id: string,
  scope: Prisma.QuotationWhereInput,
): Promise<{
  row: FullRow;
  facts: QuotationFacts;
  deal: QuotationDealFacts;
}> {
  const probe = await tx.quotation.findFirst({
    where: { id, companyId, ...scope },
    select: { dealId: true },
  });
  if (!probe) throw new NotFoundException(MSG_NOT_FOUND);
  const deal = await deals.lockForQuotationWrite(tx, companyId, probe.dealId);
  if (deal === null) throw new NotFoundException(MSG_NOT_FOUND);
  await tx.$queryRaw`
    SELECT "id" FROM "Quotation"
    WHERE "dealId" = ${probe.dealId}::uuid AND "companyId" = ${companyId}::uuid
    ORDER BY "version" FOR UPDATE`;
  const row = await tx.quotation.findFirst({
    where: { id, companyId, ...scope },
    select: FULL,
  });
  if (!row) throw new NotFoundException(MSG_NOT_FOUND);
  return { row, facts: factsOf(row, new Date()), deal };
}

export type DecisionPorts = {
  deals: Pick<
    DealsService,
    'moveToAwaitingPayment' | 'followAcceptedQuotation'
  >;
  audit: Pick<AuditService, 'record'>;
  notifications: Pick<NotificationsService, 'create'>;
};

/** What the client drew and ticked; stored once, never changed. */
export type SignatureRecord = {
  linkId: string;
  signerName: string;
  signerJobTitle: string | null;
  strokes: number[][];
  statement: string;
  ipAddress: string | null;
  userAgent: string | null;
  pdfSha256: string;
  htmlSha256: string;
};

export type AcceptNotice = {
  userId: string;
  title: string;
  body: string;
  link: string;
  dedupeKey: string;
};

export type Acceptance =
  | {
      via: 'STAFF';
      actor: { companyId: string; id: string };
      note: string | null;
    }
  | { via: 'ONLINE'; signature: SignatureRecord; notices: AcceptNotice[] };

/**
 * SENT to ACCEPTED, the deal to Awaiting Payment, the audit row and, for the
 * client, the signature and the bell notices, all in the caller's
 * transaction. The caller holds the deal and quotation locks and has checked
 * `assertCanDecide`. False when the row was no longer SENT (nothing written).
 */
export async function acceptWithin(
  tx: Prisma.TransactionClient,
  ports: DecisionPorts,
  input: {
    row: { id: string; companyId: string; dealId: string };
    now: Date;
    by: Acceptance;
  },
): Promise<boolean> {
  const { row, now, by } = input;
  const actorId = by.via === 'STAFF' ? by.actor.id : null;
  const note = by.via === 'STAFF' ? by.note : null;
  const written = await tx.quotation.updateMany({
    where: { id: row.id, companyId: row.companyId, status: 'SENT' },
    data: {
      status: 'ACCEPTED',
      decidedAt: now,
      decidedVia: by.via,
      decidedById: actorId,
      decisionNote: note,
    },
  });
  if (written.count !== 1) return false;
  if (by.via === 'ONLINE') {
    const { signature } = by;
    await tx.quotationSignature.create({
      data: {
        companyId: row.companyId,
        quotationId: row.id,
        linkId: signature.linkId,
        signerName: signature.signerName,
        signerJobTitle: signature.signerJobTitle,
        strokes: signature.strokes,
        statement: signature.statement,
        ipAddress: signature.ipAddress,
        userAgent: signature.userAgent,
        pdfSha256: signature.pdfSha256,
        htmlSha256: signature.htmlSha256,
        signedAt: now,
      },
      select: { id: true },
    });
  }
  await ports.deals.moveToAwaitingPayment(
    tx,
    row.companyId,
    actorId,
    row.dealId,
  );
  // The deal's billing follows the accepted quotation (plan 22, 5.13).
  const figures = await tx.quotation.findFirst({
    where: { id: row.id, companyId: row.companyId },
    select: {
      billingInterval: true,
      currency: true,
      vatRate: true,
      vatAmount: true,
      total: true,
    },
  });
  if (figures !== null) {
    await ports.deals.followAcceptedQuotation(
      tx,
      row.companyId,
      actorId,
      row.dealId,
      figures,
    );
  }
  await ports.audit.record(tx, { companyId: row.companyId, id: actorId }, [
    {
      action: 'quotation.accepted',
      entityId: row.id,
      after: { note, via: by.via },
    },
  ]);
  if (by.via === 'ONLINE') {
    for (const notice of by.notices) {
      await ports.notifications.create(
        {
          companyId: row.companyId,
          userId: notice.userId,
          kind: 'QUOTATION_ACCEPTED',
          title: notice.title,
          body: notice.body,
          link: notice.link,
          dedupeKey: notice.dedupeKey,
        },
        tx,
      );
    }
  }
  return true;
}
