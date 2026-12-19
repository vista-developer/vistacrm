/**
 * Document numbers (plan 19, 5.5). `formatNumber` is pure; `allocateNumber`
 * is the one counter statement. Numbers are never derived from row counts.
 */
import { companyDay } from '../common/company-time';
import type { Prisma } from '../generated/prisma/client';

const PAD = 4;

/** `QT-2026-0001`; four digits, wider after 9999. */
export function formatNumber(
  prefix: string,
  period: string,
  value: number,
): string {
  return `${prefix}-${period}-${String(value).padStart(PAD, '0')}`;
}

/** The counter's period: the year in company time ("2026"). */
export function periodOf(now: Date, timeZone: string): string {
  return companyDay(now, timeZone).slice(0, 4);
}

type NumberDb = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * Takes the next value of the company's quotation counter for the period. One
 * statement: the first value is 1, the row then holds the value after it, and
 * two creates at once never get the same value (the upsert locks the row
 * until the transaction ends).
 */
export async function allocateNumberValue(
  tx: NumberDb,
  companyId: string,
  period: string,
): Promise<number> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "NumberSequence" ("id", "companyId", "type", "period", "nextValue", "updatedAt")
    VALUES (gen_random_uuid(), ${companyId}::uuid, 'QUOTATION'::"DocumentType", ${period}, 2, now())
    ON CONFLICT ("companyId", "type", "period")
    DO UPDATE SET "nextValue" = "NumberSequence"."nextValue" + 1, "updatedAt" = now()
    RETURNING "nextValue" - 1 AS "value"`;
  const [row] = rows;
  if (row === undefined) throw new Error('Number sequence returned no row');
  return Number(row.value);
}

/** What the next number would be, without taking it (settings preview). */
export async function peekNumberValue(
  tx: Pick<Prisma.TransactionClient, 'numberSequence'>,
  companyId: string,
  period: string,
): Promise<number> {
  const row = await tx.numberSequence.findUnique({
    where: {
      companyId_type_period: { companyId, type: 'QUOTATION', period },
    },
    select: { nextValue: true },
  });
  return row?.nextValue ?? 1;
}
