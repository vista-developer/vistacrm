import type {
  DocumentRequestCloseReason,
  Prisma,
} from '../generated/prisma/client';

/**
 * Closes the open document request of a piece of work, if there is one (plan
 * 25, 5.8). Runs inside the caller's transaction, under the work lock the
 * caller already holds. Returns the closed request's id, or null when none was open.
 */
export async function closeOpenRequest(
  tx: Prisma.TransactionClient,
  input: {
    companyId: string;
    workId: string;
    userId: string;
    reason: DocumentRequestCloseReason;
  },
): Promise<string | null> {
  const open = await tx.documentRequest.findFirst({
    where: {
      companyId: input.companyId,
      serviceCycleId: input.workId,
      closedAt: null,
    },
    select: { id: true },
  });
  if (open === null) return null;
  const closed = await tx.documentRequest.updateMany({
    where: { id: open.id, companyId: input.companyId, closedAt: null },
    data: {
      closedAt: new Date(),
      closedById: input.userId,
      closeReason: input.reason,
    },
  });
  return closed.count === 1 ? open.id : null;
}
