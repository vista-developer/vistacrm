import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'crypto';
import { PrismaClient } from '../../src/generated/prisma/client';

/**
 * SAFETY: these tests run against the shared dev database (developer decision).
 * Every test body runs inside ONE interactive transaction that is ALWAYS rolled
 * back (a sentinel error is thrown at the end), so nothing is ever persisted.
 *
 * The root client is private to this module. Specs only ever receive the
 * transaction client from withRollback, and every writing helper throws unless
 * that client is currently inside withRollback.
 */
export type Tx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

class Rollback extends Error {}

let root: PrismaClient | undefined;
function getRoot(): PrismaClient {
  root ??= new PrismaClient({
    adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      options: '-c TimeZone=UTC',
    }),
  });
  return root;
}

/** Transaction clients currently inside withRollback. Writes require membership. */
const activeTx = new WeakSet<object>();

export function assertInTx(tx: Tx): void {
  if (!activeTx.has(tx)) throw new Error('called outside withRollback');
}

export async function withRollback(
  body: (tx: Tx) => Promise<void>,
): Promise<void> {
  let failed = false;
  let bodyError: unknown;
  try {
    await getRoot().$transaction(
      async (tx) => {
        activeTx.add(tx);
        try {
          await body(tx);
        } catch (e) {
          failed = true;
          bodyError = e;
        } finally {
          activeTx.delete(tx);
        }
        throw new Rollback('rollback');
      },
      { timeout: 280_000, maxWait: 30_000 },
    );
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
  if (failed) throw bodyError;
}

/** Closes the helper-owned root connection. Call from afterAll. */
export async function disconnect(): Promise<void> {
  if (root) await root.$disconnect();
  root = undefined;
}

/** Wipes every table inside the (rolled back) transaction to emulate an empty DB. */
export async function emptyAll(tx: Tx): Promise<void> {
  assertInTx(tx);
  await tx.passwordResetToken.deleteMany();
  await tx.refreshSession.updateMany({ data: { replacedById: null } });
  await tx.refreshSession.deleteMany();
  await tx.team.deleteMany();
  await tx.user.updateMany({ data: { reportingManagerId: null } });
  await tx.user.deleteMany();
  await tx.rolePermission.deleteMany();
  await tx.companyRole.deleteMany();
  await tx.company.deleteMany();
}

/** Adapts a transaction client so runSeed's own $transaction reuses it. */
export function asSeedClient(tx: Tx): Pick<PrismaClient, '$transaction'> {
  assertInTx(tx);
  return {
    $transaction: (async (fn: (t: Tx) => Promise<unknown>) =>
      fn(tx)) as PrismaClient['$transaction'],
  };
}

/** Runs fn inside a savepoint; returns the error (and restores the tx) if it rejects. */
export async function rejection(
  tx: Tx,
  fn: () => Promise<unknown>,
): Promise<Error | null> {
  assertInTx(tx);
  await tx.$executeRawUnsafe('SAVEPOINT test_sp');
  try {
    await fn();
    await tx.$executeRawUnsafe('RELEASE SAVEPOINT test_sp');
    return null;
  } catch (e) {
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT test_sp');
    return e as Error;
  }
}

export function uid(): string {
  return randomUUID().slice(0, 8);
}

export async function mkCompany(tx: Tx) {
  assertInTx(tx);
  return tx.company.create({
    data: { name: `T-${uid()}`, timezone: 'Asia/Dubai' },
  });
}

export async function mkRole(
  tx: Tx,
  companyId: string,
  extra: Record<string, unknown> = {},
) {
  assertInTx(tx);
  const u = uid().toUpperCase();
  return tx.companyRole.create({
    data: { companyId, code: `R_${u}`, name: `Role ${u}`, ...extra },
  });
}

export async function mkUser(
  tx: Tx,
  companyId: string,
  roleId: string,
  extra: Record<string, unknown> = {},
) {
  assertInTx(tx);
  return tx.user.create({
    data: {
      companyId,
      companyRoleId: roleId,
      email: `u-${uid()}@example.test`,
      name: 'U',
      passwordHash: 'x',
      ...extra,
    },
  });
}

/** Read-only row counts. Uses the helper-owned root client unless a tx is given. */
export async function counts(client?: Tx) {
  const c = client ?? getRoot();
  const [
    companies,
    roles,
    permissions,
    users,
    teams,
    sessions,
    passwordResetTokens,
  ] = await Promise.all([
    c.company.count(),
    c.companyRole.count(),
    c.rolePermission.count(),
    c.user.count(),
    c.team.count(),
    c.refreshSession.count(),
    c.passwordResetToken.count(),
  ]);
  return {
    companies,
    roles,
    permissions,
    users,
    teams,
    sessions,
    passwordResetTokens,
  };
}
