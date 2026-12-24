import { HttpException } from '@nestjs/common';
import { hasCode } from '../common/db-helpers';
import type { EvaluatedRow } from './import-evaluate';

export const MSG_ROW_FAILED = 'This row could not be added';

export type Totals = { inserted: number; skipped: number; failed: number };

/**
 * A planned failure of one row (a form message, a unique key) rather than a
 * broken system. Only these fail a row; anything else stops the job and is
 * tried again when its lease ends.
 */
export function isRowFailure(error: unknown): boolean {
  if (error instanceof HttpException) return error.getStatus() < 500;
  return hasCode(error, 'P2002') || hasCode(error, 'P2003');
}

/** The words stored against a failed row; the form's own message when it has one. */
export function rowMessage(error: unknown): string {
  if (error instanceof HttpException && error.getStatus() < 500) {
    return error.message === '' ? MSG_ROW_FAILED : error.message;
  }
  return MSG_ROW_FAILED;
}

/** What a batch adds to the job's counts. Rows that are ready count as added. */
export function sum(rows: readonly EvaluatedRow[]): Totals {
  const totals: Totals = { inserted: 0, skipped: 0, failed: 0 };
  for (const row of rows) {
    switch (row.kind) {
      case 'READY':
        totals.inserted += 1;
        break;
      case 'DUPLICATE':
        totals.skipped += 1;
        break;
      case 'ERROR':
        totals.failed += 1;
        break;
      default: {
        const unreachable: never = row;
        return unreachable;
      }
    }
  }
  return totals;
}
