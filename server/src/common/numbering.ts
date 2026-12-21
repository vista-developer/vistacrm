/**
 * Document numbers (plan 19a, 5.9). `formatNumber` and `periodOf` are pure;
 * the counter functions are single statements. Numbers are never derived from
 * row counts. One counter per company and period, shared by every prefix.
 */
import { companyDay } from './company-time';
import type { DocumentType, Prisma } from '../generated/prisma/client';
import type { ResetEvery } from '../settings/quotation-settings';

export type NumberFormat = {
  /** `{PREFIX}/{YYYY}/{MM}/{SEQ}`. */
  pattern: string;
  /** The template's prefix, else the setting's. */
  prefix: string;
  digits: number;
};

/** `VAT/2026/12/0203` from the pattern, the company day (YYYY-MM-DD) and the counter value. */
export function formatNumber(
  format: NumberFormat,
  day: string,
  value: number,
): string {
  const year = day.slice(0, 4);
  const month = day.slice(5, 7);
  return format.pattern
    .replace('{PREFIX}', format.prefix)
    .replace('{YYYY}', year)
    .replace('{YY}', year.slice(2))
    .replace('{MM}', month)
    .replace('{SEQ}', String(value).padStart(format.digits, '0'));
}

/** The counter's period in company time: "2026", "2026-12" or "" (never). */
export function periodOf(
  now: Date,
  timeZone: string,
  resetEvery: ResetEvery = 'YEAR',
): string {
  const day = companyDay(now, timeZone);
  switch (resetEvery) {
    case 'YEAR':
      return day.slice(0, 4);
    case 'MONTH':
      return day.slice(0, 7);
    case 'NEVER':
      return '';
    default: {
      const unreachable: never = resetEvery;
      return unreachable;
    }
  }
}

type NumberDb = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * Takes the next value of the company's counter of a document type for the
 * period (quotations by default, proformas have their own). One
 * statement: the first value is 1, the row then holds the value after it, and
 * two creates at once never get the same value (the upsert locks the row
 * until the transaction ends).
 */
export async function allocateNumberValue(
  tx: NumberDb,
  companyId: string,
  period: string,
  type: DocumentType = 'QUOTATION',
): Promise<number> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "NumberSequence" ("id", "companyId", "type", "period", "nextValue", "updatedAt")
    VALUES (gen_random_uuid(), ${companyId}::uuid, ${type}::"DocumentType", ${period}, 2, now())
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
  type: DocumentType = 'QUOTATION',
): Promise<number> {
  const row = await tx.numberSequence.findUnique({
    where: {
      companyId_type_period: { companyId, type, period },
    },
    select: { nextValue: true },
  });
  return row?.nextValue ?? 1;
}

/**
 * Raises the counter of a period so the next number is `value`. It only goes
 * up: returns false, and changes nothing, when the counter is already past it.
 */
export async function raiseNextValue(
  tx: NumberDb,
  companyId: string,
  period: string,
  value: number,
  type: DocumentType = 'QUOTATION',
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ nextValue: number }[]>`
    INSERT INTO "NumberSequence" ("id", "companyId", "type", "period", "nextValue", "updatedAt")
    VALUES (gen_random_uuid(), ${companyId}::uuid, ${type}::"DocumentType", ${period}, ${value}, now())
    ON CONFLICT ("companyId", "type", "period")
    DO UPDATE SET "nextValue" = EXCLUDED."nextValue", "updatedAt" = now()
    WHERE "NumberSequence"."nextValue" <= EXCLUDED."nextValue"
    RETURNING "nextValue"`;
  return rows.length > 0;
}
