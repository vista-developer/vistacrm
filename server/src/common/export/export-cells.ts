import { Prisma } from '../../generated/prisma/client';
import { companyClock, companyDay } from '../company-time';
import type {
  ExportColumnMeta,
  ExportContext,
  ExportValue,
} from './export-columns';

export function isDay(value: ExportValue): value is { day: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    !(value instanceof Date) &&
    !Prisma.Decimal.isDecimal(value) &&
    'day' in value
  );
}

/** `YYYY-MM-DD HH:mm` on the company's wall clock. */
export function formatInstant(instant: Date, timeZone: string): string {
  return `${companyDay(instant, timeZone)} ${companyClock(instant, timeZone)}`;
}

/**
 * One value as CSV text (plan 27, B2.4): money with two places, DATE as
 * `YYYY-MM-DD`, instants in company time, yes/no as Yes/No. The formula guard
 * is applied by the CSV writer.
 */
export function toCsvCell(
  _column: ExportColumnMeta,
  value: ExportValue,
  ctx: ExportContext,
): string {
  if (value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (value instanceof Date) return formatInstant(value, ctx.timeZone);
  if (Prisma.Decimal.isDecimal(value)) return value.toFixed(2);
  if (isDay(value)) return value.day;
  return '';
}
