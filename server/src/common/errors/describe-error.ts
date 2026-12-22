import { p2002Targets } from '../db-helpers';

/** Prisma errors log name + code (+ target) only; their messages can embed query args. */
export function describeError(exception: unknown): string {
  if (!(exception instanceof Error)) return 'unknown error';
  const e = exception as Error & { code?: unknown };
  if (e.name.startsWith('PrismaClient')) {
    const code = typeof e.code === 'string' ? ` code=${e.code}` : '';
    const targets = e.code === 'P2002' ? p2002Targets(e) : [];
    const target = targets.length > 0 ? ` target=${targets.join(',')}` : '';
    return `${e.name}${code}${target}`;
  }
  return exception.stack ?? exception.name;
}

/** Mail errors log name + code/responseCode only; SMTP messages quote the recipient. */
export function describeMailError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const e = error as Error & { code?: unknown; responseCode?: unknown };
  const code = typeof e.code === 'string' ? ` code=${e.code}` : '';
  const responseCode =
    typeof e.responseCode === 'number' ? ` responseCode=${e.responseCode}` : '';
  return `${e.name}${code}${responseCode}`;
}

/**
 * Storage and file system errors log name + code only: Node puts the path, and
 * so the storage key, in the message (plan 16, 5.7).
 */
export function describeStorageError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const e = error as Error & { code?: unknown };
  const code = typeof e.code === 'string' ? ` code=${e.code}` : '';
  return `${e.name}${code}`;
}

/**
 * For code that handles mail, storage and database failures in one place (the
 * automatic proforma job): name, code and reply code only. Never the message
 * or the stack, which can quote an address or a file path.
 */
export function describeSafeError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  if (error.name.startsWith('PrismaClient')) return describeError(error);
  const e = error as Error & { status?: unknown; getStatus?: unknown };
  const status =
    typeof e.getStatus === 'function'
      ? ` status=${String((e.getStatus as () => unknown).call(error))}`
      : '';
  return `${describeMailError(error)}${status}`;
}
