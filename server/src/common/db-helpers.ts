import type { Prisma } from '../generated/prisma/client';

export function hasCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === code
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function strings(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((t): t is string => typeof t === 'string');
  }
  return typeof value === 'string' ? [value] : [];
}

/**
 * Index name or column names behind a Prisma P2002 error. The Prisma 7 pg
 * adapter does not fill `meta.target`; it puts the constraint in
 * `meta.driverAdapterError.cause.constraint` as `{ index }` or `{ fields }`.
 * Both shapes are read. Empty when the target is unknown: callers must then
 * fall back to a generic message and never guess.
 */
export function p2002Targets(error: unknown): string[] {
  if (!isRecord(error) || !isRecord(error.meta)) return [];
  const meta = error.meta;
  const legacy = strings(meta.target);
  if (legacy.length > 0) return legacy;
  const adapter = meta.driverAdapterError;
  if (!isRecord(adapter) || !isRecord(adapter.cause)) return [];
  const constraint = adapter.cause.constraint;
  if (!isRecord(constraint)) return [];
  return [...strings(constraint.index), ...strings(constraint.fields)];
}

/**
 * Per-company advisory lock held until the transaction ends. Structure changes
 * (reporting chain, last Super Admin) take it so their checks cannot race.
 */
export async function lockCompany(
  tx: Pick<Prisma.TransactionClient, '$executeRaw'>,
  companyId: string,
): Promise<void> {
  const key = `org:${companyId}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

/** Serialization failure or deadlock: the transaction may be retried once. */
export function isDeadlock(error: unknown): boolean {
  const meta = (
    error as {
      meta?: {
        code?: string;
        driverAdapterError?: { cause?: { originalCode?: string } };
      };
    } | null
  )?.meta;
  return (
    hasCode(error, 'P2034') ||
    hasCode(error, '40P01') ||
    meta?.code === '40P01' ||
    meta?.driverAdapterError?.cause?.originalCode === '40P01'
  );
}

/** A foreign key refused a write (Prisma P2003, or Postgres 23503 from the adapter). */
export function isForeignKeyViolation(error: unknown): boolean {
  const meta = (
    error as {
      meta?: {
        code?: string;
        driverAdapterError?: { cause?: { originalCode?: string } };
      };
    } | null
  )?.meta;
  return (
    hasCode(error, 'P2003') ||
    hasCode(error, '23503') ||
    meta?.code === '23503' ||
    meta?.driverAdapterError?.cause?.originalCode === '23503'
  );
}
