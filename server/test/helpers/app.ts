import './env';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  BuiltInRole,
  BUILT_IN_ROLES,
  Capability,
} from '../../prisma/seed/built-in-roles';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { BCRYPT_ROUNDS } from '../../src/common/constants';
import { MailService } from '../../src/mail/mail.service';
import type { MailMessage } from '../../src/mail/mail.types';
import { PrismaService } from '../../src/prisma/prisma.service';
import { STORAGE_PROVIDER } from '../../src/storage/storage.types';
import { assertInTx, mkCompany, mkRole, mkUser, Tx, uid } from './db';

export const TEST_PASSWORD = 'Test-Pass-123!';
export const NEW_PASSWORD = 'Brand-New-456#';

let cachedHash: string | undefined;
/** bcrypt at production cost is slow; hash the shared test password once. */
async function testPasswordHash(): Promise<string> {
  cachedHash ??= await bcrypt.hash(TEST_PASSWORD, BCRYPT_ROUNDS);
  return cachedHash;
}

/** Rollbacks performed by the $transaction double (lets tests see which branch ran). */
export const txStats = { rollbacks: 0 };

/**
 * Wraps the rolled-back transaction client so PrismaService-shaped calls go to
 * it. Only the callback form of $transaction is supported (D14). Each callback
 * runs inside its own SAVEPOINT, so a throw undoes that callback's writes just
 * like a real transaction would. Callbacks are serialised by a promise-chain
 * mutex so interleaved requests cannot roll back each other's writes.
 */
function txBound(tx: Tx): PrismaService {
  assertInTx(tx);
  let chain: Promise<unknown> = Promise.resolve();
  let n = 0;
  const run = async (fn: (t: Tx) => Promise<unknown>): Promise<unknown> => {
    const sp = `sp_${++n}`;
    await tx.$executeRawUnsafe(`SAVEPOINT ${sp}`);
    try {
      const result = await fn(tx);
      await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${sp}`);
      return result;
    } catch (e) {
      await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${sp}`);
      txStats.rollbacks++;
      throw e;
    }
  };
  const overrides: Record<string, unknown> = {
    $transaction: (fn: unknown) => {
      if (typeof fn !== 'function') {
        throw new Error('array-form $transaction is not supported in tests');
      }
      const next = chain.then(() => run(fn as (t: Tx) => Promise<unknown>));
      chain = next.catch(() => undefined);
      return next;
    },
    $connect: () => Promise.resolve(),
    $disconnect: () => Promise.resolve(),
    onModuleInit: undefined,
    onModuleDestroy: undefined,
  };
  return new Proxy(tx, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && prop in overrides) return overrides[prop];
      return Reflect.get(target, prop, receiver) as unknown;
    },
  }) as unknown as PrismaService;
}

/** Recording MailService double. Never touches the network. */
export class FakeMail {
  sent: MailMessage[] = [];
  configured = true;
  /** When set, send() rejects with this error. */
  failWith: Error | null = null;
  /** When set, send() waits for this promise before recording. */
  gate: Promise<void> | null = null;

  isConfigured = (): boolean => this.configured;

  send = async (message: MailMessage): Promise<void> => {
    if (this.gate) await this.gate;
    if (this.failWith) throw this.failWith;
    this.sent.push(message);
  };
}

export type TestAppOptions = {
  /** Replaces the default recording fake. */
  mail?: FakeMail;
  /** Replaces the file store (default: the real one under STORAGE_PATH). */
  storage?: object;
  /** Extra test-only controllers added to the app. */
  controllers?: Type<unknown>[];
  /** Extra provider replacements, for example the fake Chromium loader. */
  overrides?: { provide: unknown; useValue: unknown }[];
};

export type TestApp = INestApplication & { fakeMail: FakeMail };

/**
 * Builds a fresh app (fresh in-memory throttler store) bound to the tx.
 * MailService is always replaced by a recording fake, so no suite can reach SMTP.
 */
export async function createTestApp(
  tx: Tx,
  options: TestAppOptions = {},
): Promise<TestApp> {
  txStats.rollbacks = 0;
  const fakeMail = options.mail ?? new FakeMail();
  let builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  })
    .overrideProvider(PrismaService)
    .useValue(txBound(tx))
    .overrideProvider(MailService)
    .useValue(fakeMail);
  for (const o of options.overrides ?? []) {
    builder = builder
      .overrideProvider(o.provide as string)
      .useValue(o.useValue);
  }
  if (options.storage) {
    builder = builder
      .overrideProvider(STORAGE_PROVIDER)
      .useValue(options.storage);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<TestApp>({
    rawBody: true,
  });
  configureApp(app);
  await app.init();
  app.fakeMail = fakeMail;
  return app;
}

export type TestUser = {
  id: string;
  email: string;
  companyId: string;
  roleId: string;
};

export async function mkBuiltInRole(
  tx: Tx,
  companyId: string,
  def: BuiltInRole,
): Promise<{ id: string }> {
  assertInTx(tx);
  const role = await tx.companyRole.create({
    data: {
      companyId,
      code: def.code,
      name: def.name,
      systemRole: def.code,
      isSystem: true,
    },
  });
  if (def.matrix) {
    for (const [module, d] of Object.entries(def.matrix)) {
      const flag = (c: Capability): boolean => d.flags.includes(c);
      await tx.rolePermission.create({
        data: {
          companyId,
          roleId: role.id,
          module: module as keyof typeof def.matrix,
          scope: d.scope,
          canView: flag('canView'),
          canCreate: flag('canCreate'),
          canEdit: flag('canEdit'),
          canDelete: flag('canDelete'),
          canImport: flag('canImport'),
          canExport: flag('canExport'),
          canAssign: flag('canAssign'),
          canSend: flag('canSend'),
          canConfigure: flag('canConfigure'),
        },
      });
    }
  }
  return role;
}

/** A company with a Sales user whose password is TEST_PASSWORD. */
export async function mkLoginUser(
  tx: Tx,
  opts: { roleCode?: string; extra?: Record<string, unknown> } = {},
): Promise<TestUser> {
  const company = await mkCompany(tx);
  const def =
    BUILT_IN_ROLES.find((r) => r.code === (opts.roleCode ?? 'SALES')) ??
    BUILT_IN_ROLES[3];
  const role = await mkBuiltInRole(tx, company.id, def);
  const user = await mkUser(tx, company.id, role.id, {
    passwordHash: await testPasswordHash(),
    ...opts.extra,
  });
  return {
    id: user.id,
    email: user.email,
    companyId: company.id,
    roleId: role.id,
  };
}

/** Extra user in an existing company (same role). */
export async function mkLoginUserIn(
  tx: Tx,
  companyId: string,
  roleId: string,
  extra: Record<string, unknown> = {},
): Promise<TestUser> {
  const user = await mkUser(tx, companyId, roleId, {
    passwordHash: await testPasswordHash(),
    email: `u-${uid()}@example.test`,
    ...extra,
  });
  return { id: user.id, email: user.email, companyId, roleId };
}

export { mkRole };

/** Pulls `name=value` pairs out of Set-Cookie headers. */
export function parseSetCookies(res: request.Response): {
  raw: Record<string, string>;
  value: Record<string, string>;
} {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  const raw: Record<string, string> = {};
  const value: Record<string, string> = {};
  for (const line of header ?? []) {
    const [pair] = line.split(';');
    const idx = pair.indexOf('=');
    const name = pair.slice(0, idx);
    raw[name] = line;
    value[name] = pair.slice(idx + 1);
  }
  return { raw, value };
}

export type Session = {
  accessToken: string;
  at: string; // vista_at cookie value
  rt: string; // vista_rt cookie value
  body: { success: boolean; data: Record<string, unknown> };
};

export function cookieHeader(parts: { at?: string; rt?: string }): string {
  const out: string[] = [];
  if (parts.at !== undefined) out.push(`vista_at=${parts.at}`);
  if (parts.rt !== undefined) out.push(`vista_rt=${parts.rt}`);
  return out.join('; ');
}

export async function login(
  app: INestApplication,
  email: string,
  password: string = TEST_PASSWORD,
): Promise<Session> {
  const res = await request(app.getHttpServer() as App)
    .post('/auth/login')
    .send({ email, password })
    .expect(200);
  const cookies = parseSetCookies(res);
  const body = res.body as Session['body'];
  return {
    accessToken: body.data.accessToken as string,
    at: cookies.value.vista_at,
    rt: cookies.value.vista_rt,
    body,
  };
}
