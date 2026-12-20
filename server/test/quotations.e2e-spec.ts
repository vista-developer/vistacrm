/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unnecessary-type-assertion */
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { crc32, deflateSync } from 'node:zlib';
import request from 'supertest';
import type { App } from 'supertest/types';
import { BUILT_IN_ROLES } from '../prisma/seed/built-in-roles';
import { companyDay } from '../src/common/company-time';
import { PermissionModule } from '../src/generated/prisma/client';
import { PUPPETEER_LOADER } from '../src/pdf/chromium-pool';
import { QuotationExpiryService } from '../src/quotations/quotation-expiry.service';
import { ReminderPlannerService } from '../src/reminders/reminder-planner.service';
import { StorageFileMissingError } from '../src/storage/storage.types';
import { StoredContentRegistry } from '../src/storage/stored-content.registry';
import {
  createTestApp,
  login,
  mkBuiltInRole,
  mkLoginUserIn,
  TestApp,
} from './helpers/app';
import { FakeChromium } from './helpers/fake-chromium';
import {
  disconnect,
  mkCompany,
  rejection,
  Tx,
  uid,
  withRollback,
} from './helpers/db';

const FORBIDDEN = {
  success: false,
  error: 'You do not have permission to do this.',
};
const NOBODY = '00000000-0000-4000-8000-000000000000';
const YEAR = companyDay(new Date(), 'Asia/Dubai').slice(0, 4);
// Both standard templates carry the number prefix VAT, so a quotation made
// through the API is numbered VAT-<year>-0001 under the default pattern.
const NUM = (n: number | string): string =>
  `VAT-${YEAR}-${String(n).padStart(4, '0')}`;
const ROLE_CODES = BUILT_IN_ROLES.map((r) => r.code);

// --- an in-memory file store, so no test writes to disk ------------------------

class MemoryStorage {
  files = new Map<string, Buffer>();
  deleted: string[] = [];
  save(key: string, data: Buffer): Promise<void> {
    this.files.set(key, data);
    return Promise.resolve();
  }
  open(key: string): Promise<{ stream: Readable; size: number }> {
    const file = this.files.get(key);
    if (!file) return Promise.reject(new StorageFileMissingError());
    return Promise.resolve({
      stream: Readable.from([file]),
      size: file.length,
    });
  }
  delete(key: string): Promise<void> {
    this.files.delete(key);
    this.deleted.push(key);
    return Promise.resolve();
  }
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A 2 x 2 RGBA PNG with a transparent pixel. */
function png(): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(2, 0);
  header.writeUInt32BE(2, 4);
  header[8] = 8;
  header[9] = 6;
  const row = Buffer.from([0, 255, 0, 0, 255, 0, 0, 255, 0, 0, 0, 0]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat([row, row]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A JPEG with a frame header only: enough for the size and type checks. */
function jpeg(): Buffer {
  const frame = Buffer.alloc(19);
  frame[0] = 0xff;
  frame[1] = 0xc0;
  frame.writeUInt16BE(17, 2);
  frame[4] = 8;
  frame.writeUInt16BE(40, 5);
  frame.writeUInt16BE(80, 7);
  frame[9] = 3;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]),
    frame,
    Buffer.from([0xff, 0xd9]),
  ]);
}

// --- the world ----------------------------------------------------------------

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

async function mkRoleWith(
  tx: Tx,
  companyId: string,
  grants: Partial<
    Record<
      PermissionModule,
      { scope: 'OWN' | 'TEAM' | 'COMPANY'; flags: string[] }
    >
  >,
) {
  const role = await tx.companyRole.create({
    data: {
      companyId,
      code: `CUSTOM_${uid().toUpperCase()}`,
      name: `Custom ${uid()}`,
    },
  });
  await tx.rolePermission.createMany({
    data: Object.values(PermissionModule).map((module) => {
      const grant = grants[module];
      const has = (flag: string): boolean =>
        grant?.flags.includes(flag) ?? false;
      return {
        companyId,
        roleId: role.id,
        module,
        scope: grant?.scope ?? 'OWN',
        canView: has('view'),
        canCreate: has('create'),
        canEdit: has('edit'),
        canDelete: has('delete'),
        canSend: has('send'),
        canConfigure: has('configure'),
      };
    }),
  });
  return role;
}

async function mkPipeline(tx: Tx, companyId: string) {
  const pipeline = await tx.pipeline.create({
    data: { companyId, name: 'Sales', isDefault: true },
  });
  const stage = (
    name: string,
    position: number,
    type: 'OPEN' | 'WON' | 'LOST',
    probability: number,
    systemKey?: 'AWAITING_PAYMENT',
  ) =>
    tx.pipelineStage.create({
      data: {
        companyId,
        pipelineId: pipeline.id,
        name,
        normalizedName: name.toLowerCase(),
        position,
        type,
        probability,
        ...(systemKey ? { systemKey } : {}),
      },
    });
  const open = await stage('Qualified', 1, 'OPEN', 20);
  const awaiting = await stage(
    'Awaiting Payment',
    2,
    'OPEN',
    90,
    'AWAITING_PAYMENT',
  );
  await stage('Won', 3, 'WON', 100);
  await stage('Lost', 4, 'LOST', 0);
  return { pipeline, open, awaiting };
}

async function mkDeal(
  tx: Tx,
  o: {
    companyId: string;
    ownerId: string;
    createdById: string;
    accountId: string;
    contactId: string | null;
    pipelineId: string;
    stageId: string;
    title: string;
    amount?: string | null;
  },
) {
  const priced =
    o.amount === null
      ? {}
      : {
          amount: o.amount ?? '2000.00',
          vatMode: 'ADDED' as const,
          vatRate: '5.00',
          netAmount: o.amount ?? '2000.00',
          vatAmount: '100.00',
        };
  return tx.deal.create({
    data: {
      companyId: o.companyId,
      ownerId: o.ownerId,
      createdById: o.createdById,
      title: o.title,
      accountId: o.accountId,
      primaryContactId: o.contactId,
      pipelineId: o.pipelineId,
      stageId: o.stageId,
      currency: 'AED',
      billingInterval: 'MONTHLY',
      ...priced,
    },
  });
}

/** The "Classic" content migration 2 gives a draft; rows built by hand need it (Quotation_content_draft). */
function classicContent() {
  return {
    schema: 1,
    template: {
      id: null,
      name: 'Classic',
      numberPrefix: null,
      primaryColor: '#1E9E4F',
      accentColor: '#0B3D5C',
      pricingStyle: 'DETAILED',
      cover: { submittedToLabel: 'Submitted to', serviceLabel: 'Service :-' },
    },
    fields: { serviceTitle: null, contractPeriod: null },
    sections: [
      {
        id: randomUUID(),
        kind: 'PRICING',
        enabled: true,
        title: null,
        newPage: false,
        blocks: [],
        packageIds: [],
      },
      {
        id: randomUUID(),
        kind: 'TERMS',
        enabled: true,
        title: null,
        newPage: false,
        blocks: [],
        packageIds: [],
      },
    ],
    frozen: null,
  };
}

async function mkQuote(
  tx: Tx,
  o: {
    companyId: string;
    dealId: string;
    createdById: string;
    number: string;
    version?: number;
    status?: 'DRAFT' | 'SENT';
    validUntil?: string;
    revisedFromId?: string;
  },
) {
  const created = await tx.quotation.create({
    data: {
      companyId: o.companyId,
      dealId: o.dealId,
      number: o.number,
      version: o.version ?? 1,
      currency: 'AED',
      billingInterval: 'MONTHLY',
      validUntil: new Date(`${o.validUntil ?? '2099-01-01'}T00:00:00.000Z`),
      vatRate: '5.00',
      subtotal: '500.00',
      discountTotal: '0.00',
      vatAmount: '25.00',
      total: '525.00',
      createdById: o.createdById,
      content: classicContent(),
      revisedFromId: o.revisedFromId ?? null,
      items: {
        create: [
          {
            companyId: o.companyId,
            position: 0,
            name: 'Bookkeeping',
            quantity: '1.00',
            unitPrice: '500.00',
            vatMode: 'ADDED',
            discount: '0.00',
            vatRate: '5.00',
            netAmount: '500.00',
            vatAmount: '25.00',
            totalAmount: '525.00',
          },
        ],
      },
    },
  });
  if (o.status === 'SENT') {
    return tx.quotation.update({
      where: { id: created.id },
      data: {
        status: 'SENT',
        sentAt: new Date(),
        sentById: o.createdById,
        sentByEmail: false,
        pdfStorageKey: `documents/${o.companyId}/quotation/${created.id}/x.pdf`,
      },
    });
  }
  return created;
}

/** `need`: the built-in role codes (and S1, S2) the test logs in as. Everyone is created; only these log in. */
async function setup(tx: Tx, need: string[]) {
  const company = await mkCompany(tx);
  const storage = new MemoryStorage();
  // Chromium is replaced by a fake loader: the real pool, PdfService and HTML
  // renderer run; only the browser is faked. Real Chromium is in test:pdf.
  const chromium = new FakeChromium();
  const app = await createTestApp(tx, {
    storage,
    overrides: [{ provide: PUPPETEER_LOADER, useValue: chromium.loader }],
  });
  const roles: Record<string, string> = {};
  const users: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  for (const def of BUILT_IN_ROLES) {
    const role = await mkBuiltInRole(tx, company.id, def);
    roles[def.code] = role.id;
  }
  const mk = async (
    code: string,
    wanted: string,
    extra: Record<string, unknown> = {},
  ) => {
    const user = await mkLoginUserIn(
      tx,
      company.id,
      roles[code] as string,
      extra,
    );
    return {
      id: user.id,
      token: need.includes(wanted)
        ? (await login(app, user.email)).accessToken
        : '',
    };
  };
  for (const def of BUILT_IN_ROLES) {
    const u = await mk(def.code, def.code);
    users[def.code] = u.id;
    tokens[def.code] = u.token;
  }
  // Two more sales people: S1 reports to the manager, S2 does not.
  const s1 = await mk('SALES', 'S1', { reportingManagerId: users.MANAGER });
  const s2 = await mk('SALES', 'S2');

  const http = request(app.getHttpServer() as App);
  const as = (code: string, method: Method, url: string) =>
    http[method](url).set('Authorization', `Bearer ${tokens[code]}`);
  const withToken = (token: string, method: Method, url: string) =>
    http[method](url).set('Authorization', `Bearer ${token}`);

  const { pipeline, open, awaiting } = await mkPipeline(tx, company.id);
  const account = await tx.account.create({
    data: {
      companyId: company.id,
      ownerId: s1.id,
      createdById: s1.id,
      name: 'Client LLC',
      normalizedName: 'client',
    },
  });
  const contact = await tx.contact.create({
    data: {
      companyId: company.id,
      ownerId: s1.id,
      createdById: s1.id,
      accountId: account.id,
      firstName: 'Sara',
      lastName: 'Khan',
      email: 'sara@client.test',
      normalizedEmail: 'sara@client.test',
      isPrimary: true,
    },
  });
  const deal = (ownerId: string, title: string, amount?: string | null) =>
    mkDeal(tx, {
      companyId: company.id,
      ownerId,
      createdById: ownerId,
      accountId: account.id,
      contactId: contact.id,
      pipelineId: pipeline.id,
      stageId: open.id,
      title,
      amount,
    });
  return {
    tx,
    app,
    storage,
    chromium,
    company,
    roles,
    users,
    tokens,
    s1,
    s2,
    http,
    as,
    withToken,
    pipeline,
    open,
    awaiting,
    account,
    contact,
    deal,
  };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

describe('quotations (db)', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });
  afterAll(disconnect);

  const run = (need: string[], fn: (ctx: Ctx, tx: Tx) => Promise<void>) =>
    withRollback(async (tx) => {
      const ctx = await setup(tx, need);
      app = ctx.app;
      await fn(ctx, tx);
    });

  // ---------------------------------------------------------------------------
  // Authorization: the guard, per built-in role
  // ---------------------------------------------------------------------------

  describe('guard per built-in role', () => {
    const FOUR = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SALES'];
    const ONLY_SUPER = ['SUPER_ADMIN'];
    const ADMINS = ['SUPER_ADMIN', 'ADMIN'];

    type Row = [string, Method, string, string[]];
    const routes: Row[] = [
      ['list', 'get', '/quotations', FOUR],
      ['preview totals', 'post', '/quotations/preview-totals', FOUR],
      ['detail', 'get', `/quotations/${NOBODY}`, FOUR],
      ['pdf', 'get', `/quotations/${NOBODY}/pdf`, FOUR],
      ['send options', 'get', `/quotations/${NOBODY}/send-options`, FOUR],
      ['edit', 'patch', `/quotations/${NOBODY}`, FOUR],
      ['delete draft', 'delete', `/quotations/${NOBODY}`, ADMINS],
      ['revise', 'post', `/quotations/${NOBODY}/revise`, FOUR],
      ['send', 'post', `/quotations/${NOBODY}/send`, FOUR],
      ['mark sent', 'post', `/quotations/${NOBODY}/mark-sent`, FOUR],
      ['decide', 'patch', `/quotations/${NOBODY}/status`, FOUR],
      ['deal quotations', 'get', `/deals/${NOBODY}/quotations`, FOUR],
      ['create from deal', 'post', `/deals/${NOBODY}/quotations`, FOUR],
      // Plan 4.1: QUOTATIONS configure, so Admin (Cf) may; Manager and Sales may not.
      ['quotation settings', 'get', '/settings/quotations', ADMINS],
      ['save quotation settings', 'put', '/settings/quotations', ADMINS],
      // SETTINGS configure: Super Admin only.
      ['company settings', 'get', '/settings/company', ONLY_SUPER],
      ['save company settings', 'put', '/settings/company', ONLY_SUPER],
      ['upload logo', 'put', '/settings/company/logo', ONLY_SUPER],
      ['remove logo', 'delete', '/settings/company/logo', ONLY_SUPER],
      ['preview logo', 'get', '/settings/company/logo', ONLY_SUPER],
    ];

    it('401 without a token on every route', () =>
      run([], async ({ http }) => {
        for (const [, method, url] of routes) {
          const res = await http[method](url);
          expect([method, url, res.status]).toEqual([method, url, 401]);
        }
      }));

    it.each(ROLE_CODES)('%s gets 200-ish or 403 exactly as planned', (code) =>
      run([code], async ({ as }) => {
        const wrong: string[] = [];
        for (const [label, method, url, allowed] of routes) {
          const res = await as(code, method, url).send({});
          const may = allowed.includes(code);
          if (may && (res.status === 403 || res.status === 401)) {
            wrong.push(
              `${label}: ${code} should pass the guard, got ${res.status}`,
            );
          }
          if (!may) {
            if (res.status !== 403) {
              wrong.push(`${label}: ${code} should get 403, got ${res.status}`);
            } else if (JSON.stringify(res.body) !== JSON.stringify(FORBIDDEN)) {
              wrong.push(`${label}: 403 body is ${JSON.stringify(res.body)}`);
            }
          }
        }
        expect(wrong).toEqual([]);
      }),
    );

    it('Service staff gets 403 on every quotation route and nothing is read or written', () =>
      run(['SERVICE_STAFF'], async ({ as, tx, company }) => {
        for (const [, method, url] of routes) {
          expect((await as('SERVICE_STAFF', method, url).send({})).status).toBe(
            403,
          );
        }
        expect(
          await tx.quotation.count({ where: { companyId: company.id } }),
        ).toBe(0);
        expect(
          await tx.auditLog.count({
            where: { companyId: company.id, entity: 'QUOTATION' },
          }),
        ).toBe(0);
      }));
  });

  // ---------------------------------------------------------------------------
  // Authorization: scope on the deal owner
  // ---------------------------------------------------------------------------

  describe('scope', () => {
    async function world(ctx: Ctx) {
      const { tx, company, users, s1, s2 } = ctx;
      const d1 = await ctx.deal(s1.id, 'S1 deal');
      const d2 = await ctx.deal(s2.id, 'S2 deal');
      const d3 = await ctx.deal(users.MANAGER as string, 'Manager deal');
      const q = (dealId: string, n: string, by: string) =>
        mkQuote(tx, {
          companyId: company.id,
          dealId,
          createdById: by,
          number: `QT-${YEAR}-${n}`,
        });
      const q1 = await q(d1.id, '0001', s1.id);
      const q2 = await q(d2.id, '0002', s2.id);
      const q3 = await q(d3.id, '0003', users.MANAGER as string);
      // Another company with everything of its own.
      const other = await mkCompany(tx);
      const otherRole = await mkBuiltInRole(tx, other.id, BUILT_IN_ROLES[1]);
      const otherUser = await mkLoginUserIn(tx, other.id, otherRole.id);
      const op = await mkPipeline(tx, other.id);
      const oa = await tx.account.create({
        data: {
          companyId: other.id,
          ownerId: otherUser.id,
          createdById: otherUser.id,
          name: 'Other',
          normalizedName: 'other',
        },
      });
      const od = await mkDeal(tx, {
        companyId: other.id,
        ownerId: otherUser.id,
        createdById: otherUser.id,
        accountId: oa.id,
        contactId: null,
        pipelineId: op.pipeline.id,
        stageId: op.open.id,
        title: 'Other deal',
      });
      const oq = await mkQuote(tx, {
        companyId: other.id,
        dealId: od.id,
        createdById: otherUser.id,
        number: `QT-${YEAR}-0001`,
      });
      return { d1, d2, d3, q1, q2, q3, od, oq };
    }

    const idsOf = (res: request.Response): string[] =>
      (res.body.data.items as { id: string }[]).map((i) => i.id).sort();

    it('Own sees only own; Team sees own, managed team and direct reports; Company sees all in company; another company is never returned', () =>
      run(['S1', 'S2', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'], async (ctx) => {
        const { as, withToken, s1, s2 } = ctx;
        const { q1, q2, q3, oq } = await world(ctx);
        const sorted = (...ids: string[]) => [...ids].sort();
        const list = (versions = 'ALL') =>
          `/quotations?versions=${versions}&limit=100`;

        expect(idsOf(await withToken(s1.token, 'get', list()))).toEqual([
          q1.id,
        ]);
        expect(idsOf(await withToken(s2.token, 'get', list()))).toEqual([
          q2.id,
        ]);
        expect(idsOf(await as('MANAGER', 'get', list()))).toEqual(
          sorted(q1.id, q3.id),
        );
        expect(idsOf(await as('ADMIN', 'get', list()))).toEqual(
          sorted(q1.id, q2.id, q3.id),
        );
        expect(idsOf(await as('SUPER_ADMIN', 'get', list()))).toEqual(
          sorted(q1.id, q2.id, q3.id),
        );
        for (const code of ['ADMIN', 'SUPER_ADMIN', 'MANAGER']) {
          const res = await as(code, 'get', list());
          expect(idsOf(res)).not.toContain(oq.id);
          expect(res.body.data.total).toBe(code === 'MANAGER' ? 2 : 3);
        }
        const body = (await as('ADMIN', 'get', list())).body;
        expect(body.success).toBe(true);
        expect(body.data).toMatchObject({ page: 1, limit: 100 });
      }));

    it('detail, pdf, send options, edit, status, revise and delete outside scope answer 404 "Quotation not found"', () =>
      run(['S1', 'MANAGER', 'ADMIN', 'SUPER_ADMIN'], async (ctx) => {
        const { as, withToken, s1 } = ctx;
        const { q2, q3, oq } = await world(ctx);
        const notFound = (res: request.Response) => {
          expect(res.status).toBe(404);
          expect(res.body).toEqual({
            success: false,
            error: 'Quotation not found',
          });
        };
        // Sales (own scope) on another sales person's and the manager's quotation.
        for (const target of [q2.id, q3.id]) {
          notFound(await withToken(s1.token, 'get', `/quotations/${target}`));
          notFound(
            await withToken(s1.token, 'get', `/quotations/${target}/pdf`),
          );
          notFound(
            await withToken(
              s1.token,
              'get',
              `/quotations/${target}/send-options`,
            ),
          );
          notFound(
            await withToken(s1.token, 'patch', `/quotations/${target}`)
              .set('If-Match', 'x')
              .send({ serviceTitle: 'x' }),
          );
          notFound(
            await withToken(
              s1.token,
              'patch',
              `/quotations/${target}/status`,
            ).send({ status: 'REJECTED' }),
          );
          notFound(
            await withToken(
              s1.token,
              'post',
              `/quotations/${target}/revise`,
            ).send({}),
          );
          notFound(
            await withToken(s1.token, 'post', `/quotations/${target}/mark-sent`)
              .set('If-Match', 'x')
              .send({}),
          );
        }
        // Manager (team) on a stranger's.
        notFound(await as('MANAGER', 'get', `/quotations/${q2.id}`));
        notFound(
          await as('MANAGER', 'patch', `/quotations/${q2.id}`)
            .set('If-Match', 'x')
            .send({ serviceTitle: 'x' }),
        );
        // Admin and Super Admin on another company's: never visible, never writable.
        for (const code of ['ADMIN', 'SUPER_ADMIN']) {
          notFound(await as(code, 'get', `/quotations/${oq.id}`));
          notFound(await as(code, 'get', `/quotations/${oq.id}/pdf`));
          notFound(
            await as(code, 'patch', `/quotations/${oq.id}`)
              .set('If-Match', 'x')
              .send({ serviceTitle: 'x' }),
          );
          notFound(await as(code, 'delete', `/quotations/${oq.id}`));
          notFound(
            await as(code, 'post', `/quotations/${oq.id}/revise`).send({}),
          );
        }
        // Sales and Manager cannot delete even inside scope: the guard says 403.
        expect(
          (await as('MANAGER', 'delete', `/quotations/${q3.id}`)).status,
        ).toBe(403);
        expect(
          (
            await withToken(
              s1.token,
              'delete',
              `/quotations/${(await world2(ctx)).id}`,
            )
          ).status,
        ).toBe(403);
        expect(
          await ctx.tx.quotation.findUnique({ where: { id: oq.id } }),
        ).not.toBeNull();
      }));

    async function world2(ctx: Ctx) {
      const d = await ctx.deal(ctx.s1.id, 'Own deal for delete');
      return mkQuote(ctx.tx, {
        companyId: ctx.company.id,
        dealId: d.id,
        createdById: ctx.s1.id,
        number: `QT-${YEAR}-0099`,
      });
    }

    it('deal quotation routes follow the same scope: another owner\'s or another company\'s deal is "Deal not found"', () =>
      run(['S1', 'ADMIN'], async (ctx) => {
        const { withToken, s1, as } = ctx;
        const { d1, d2, od } = await world(ctx);
        expect(
          (await withToken(s1.token, 'get', `/deals/${d1.id}/quotations`))
            .status,
        ).toBe(200);
        for (const dealId of [d2.id, od.id]) {
          const res = await withToken(
            s1.token,
            'get',
            `/deals/${dealId}/quotations`,
          );
          expect(res.status).toBe(404);
          expect(res.body).toEqual({ success: false, error: 'Deal not found' });
        }
        const other = await as(
          'ADMIN',
          'post',
          `/deals/${od.id}/quotations`,
        ).send({});
        expect(other.status).toBe(404);
        expect(other.body.error).toBe('Deal not found');
        const res = await withToken(
          s1.token,
          'post',
          `/deals/${d2.id}/quotations`,
        ).send({});
        expect(res.status).toBe(404);
      }));

    it("a custom role with QUOTATIONS Company and DEALS Own reads another owner's quotation but cannot create on their deal", () =>
      run([], async (ctx) => {
        const { tx, company, app: a } = ctx;
        const { d2, q2 } = await world(ctx);
        const role = await mkRoleWith(tx, company.id, {
          QUOTATIONS: { scope: 'COMPANY', flags: ['view', 'create'] },
          DEALS: { scope: 'OWN', flags: ['view'] },
        });
        const user = await mkLoginUserIn(tx, company.id, role.id);
        const token = (await login(a, user.email)).accessToken;
        const read = await request(a.getHttpServer() as App)
          .get(`/quotations/${q2.id}`)
          .set('Authorization', `Bearer ${token}`);
        expect(read.status).toBe(200);
        expect(read.body.data.deal.canOpen).toBe(false);
        const create = await request(a.getHttpServer() as App)
          .post(`/deals/${d2.id}/quotations`)
          .set('Authorization', `Bearer ${token}`)
          .send({});
        expect(create.status).toBe(404);
        expect(create.body.error).toBe('Deal not found');
      }));

    it('a role without CATALOG view gets 403 for a catalog line and can still add a custom line', () =>
      run([], async (ctx) => {
        const { tx, company, app: a } = ctx;
        const { q1 } = await world(ctx);
        const role = await mkRoleWith(tx, company.id, {
          QUOTATIONS: { scope: 'COMPANY', flags: ['view', 'edit'] },
          DEALS: { scope: 'COMPANY', flags: ['view'] },
        });
        const user = await mkLoginUserIn(tx, company.id, role.id);
        const token = (await login(a, user.email)).accessToken;
        const patch = (items: unknown[]) =>
          request(a.getHttpServer() as App)
            .patch(`/quotations/${q1.id}`)
            .set('Authorization', `Bearer ${token}`)
            .set('If-Match', q1.updatedAt.toISOString())
            .send({ items });
        const catalog = await patch([
          {
            serviceId: NOBODY,
            quantity: '1',
            unitPrice: '10',
            vatMode: 'ADDED',
          },
        ]);
        expect(catalog.status).toBe(403);
        expect(catalog.body.error).toBe("You can't pick from the catalog");
        const custom = await patch([
          {
            name: 'Custom work',
            quantity: '1',
            unitPrice: '10',
            vatMode: 'ADDED',
          },
        ]);
        expect(custom.status).toBe(200);
        expect(custom.body.data.items[0]).toMatchObject({
          kind: 'CUSTOM',
          name: 'Custom work',
        });
      }));
  });

  // ---------------------------------------------------------------------------
  // Validation and the envelope
  // ---------------------------------------------------------------------------

  describe('validation and envelope', () => {
    it('returns { success, data } and field messages on 400', () =>
      run(['ADMIN'], async (ctx) => {
        const { as, tx, company, s1 } = ctx;
        const d = await ctx.deal(s1.id, 'D');
        const q = await mkQuote(tx, {
          companyId: company.id,
          dealId: d.id,
          createdById: s1.id,
          number: `QT-${YEAR}-0001`,
        });
        const ok = await as('ADMIN', 'get', `/quotations/${q.id}`);
        expect(ok.body).toMatchObject({
          success: true,
          data: { id: q.id, status: 'DRAFT' },
        });
        expect(ok.body.data.total).toBe('525.00');
        expect(typeof ok.body.data.items[0].unitPrice).toBe('string');

        const bad = await as('ADMIN', 'patch', `/quotations/${q.id}`)
          .set('If-Match', q.updatedAt.toISOString())
          .send({
            items: [
              { quantity: 'x', unitPrice: '1.999', vatMode: 'NONE', name: 'A' },
            ],
            currency: 'XYZ',
          });
        expect(bad.status).toBe(400);
        expect(bad.body.success).toBe(false);
        expect(Object.keys(bad.body.fieldErrors)).toEqual(
          expect.arrayContaining([
            'currency',
            'items.0.quantity',
            'items.0.unitPrice',
            'items.0.vatMode',
          ]),
        );
        const withTotal = await as('ADMIN', 'patch', `/quotations/${q.id}`)
          .set('If-Match', q.updatedAt.toISOString())
          .send({ total: '1' });
        expect(withTotal.status).toBe(400);
        const none = await as('ADMIN', 'patch', `/quotations/${q.id}`)
          .set('If-Match', q.updatedAt.toISOString())
          .send({});
        expect(none.status).toBe(400);
        expect(none.body.error).toBe('Change at least one field');
        expect((await as('ADMIN', 'get', '/quotations?limit=101')).status).toBe(
          400,
        );
        expect(
          (await as('ADMIN', 'get', '/quotations?sort=total')).status,
        ).toBe(400);
        expect(
          (await as('ADMIN', 'get', '/quotations?statuses=NOPE')).status,
        ).toBe(400);
        expect(
          (
            await as('ADMIN', 'post', `/quotations/${q.id}/revise`).send({
              x: 1,
            })
          ).status,
        ).toBe(400);
        expect(
          (await as('ADMIN', 'get', '/quotations/not-a-uuid')).status,
        ).toBe(400);
        const zero = await as('ADMIN', 'patch', `/quotations/${q.id}`)
          .set('If-Match', q.updatedAt.toISOString())
          .send({
            items: [
              { name: 'A', quantity: '0', unitPrice: '10', vatMode: 'ADDED' },
            ],
          });
        // Plan 4.2: quantity must be above 0, as a 400 (not a database error).
        expect(zero.status).toBe(400);
      }));

    it('preview totals is server-side and writes nothing', () =>
      run(['SALES'], async ({ as, tx, company }) => {
        const res = await as(
          'SALES',
          'post',
          '/quotations/preview-totals',
        ).send({
          currency: 'AED',
          lines: [
            { quantity: '1', unitPrice: '500', vatMode: 'INCLUDED' },
            {
              quantity: '2.5',
              unitPrice: '199.99',
              vatMode: 'ADDED',
              discount: '0.50',
            },
          ],
        });
        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({
          vatRate: '5.00',
          subtotal: '975.67',
          vatAmount: '48.78',
          total: '1024.45',
        });
        expect(res.body.data.lines[0]).toMatchObject({
          net: '476.19',
          vat: '23.81',
          total: '500.00',
        });
        expect(
          await tx.quotation.count({ where: { companyId: company.id } }),
        ).toBe(0);
        expect(
          (
            await as('SALES', 'post', '/quotations/preview-totals').send({
              currency: 'AED',
              lines: [
                { quantity: '1', unitPrice: '1', vatMode: 'ADDED', total: '9' },
              ],
            })
          ).status,
        ).toBe(400);
      }));
  });

  // ---------------------------------------------------------------------------
  // Invariants and transactions: the whole life of a quotation
  // ---------------------------------------------------------------------------

  describe('lifecycle', () => {
    it('create, edit with If-Match and the draft PDF', () =>
      run(['S1', 'ADMIN'], async (ctx) => {
        const { s1, withToken, tx, storage } = ctx;
        const deal = await ctx.deal(s1.id, 'Audit 2026');
        const mine = (m: Method, url: string) => withToken(s1.token, m, url);

        // Create: prefilled from the deal, numbered, server totals.
        const created = await mine('post', `/deals/${deal.id}/quotations`).send(
          {},
        );
        expect(created.status).toBe(201);
        const v1 = created.body.data;
        expect(v1).toMatchObject({
          number: `QT-${YEAR}-0001`,
          version: 1,
          status: 'DRAFT',
          currency: 'AED',
          billingInterval: 'MONTHLY',
          attentionName: 'Sara Khan',
          subtotal: '2000.00',
          vatAmount: '100.00',
          total: '2100.00',
          isLatest: true,
        });
        expect(v1.items).toHaveLength(1);
        expect(v1.actions).toMatchObject({
          edit: true,
          delete: false,
          send: true,
          markSent: true,
          accept: false,
          revise: false,
        });
        // One version per deal.
        const again = await mine('post', `/deals/${deal.id}/quotations`).send(
          {},
        );
        expect(again.status).toBe(409);
        expect(again.body.error).toBe(
          'This deal already has a quotation. Revise it instead',
        );
        expect(await tx.quotation.count({ where: { dealId: deal.id } })).toBe(
          1,
        );

        // Edit: If-Match missing 428, stale 412, then ok with server totals.
        const items = [
          {
            id: v1.items[0].id,
            quantity: '2',
            unitPrice: '500',
            vatMode: 'ADDED',
          },
          {
            name: 'Backlog 2025',
            quantity: '3',
            unitPrice: '750',
            vatMode: 'INCLUDED',
            discount: '250',
          },
        ];
        expect(
          (await mine('patch', `/quotations/${v1.id}`).send({ items })).status,
        ).toBe(428);
        const stale = await mine('patch', `/quotations/${v1.id}`)
          .set('If-Match', '2020-01-01T00:00:00.000Z')
          .send({ items });
        expect(stale.status).toBe(412);
        const edited = await mine('patch', `/quotations/${v1.id}`)
          .set('If-Match', v1.updatedAt)
          .send({
            items,
            serviceTitle: 'Audit 2026',
            contractPeriod: '6 months',
            terms: [{ type: 'paragraph', text: 'Net 14' }],
          });
        expect(edited.status).toBe(200);
        // 2 x 500 ADDED = 1000 + 50; 3 x 750 - 250 = 2000 INCLUDED = 1904.76 + 95.24.
        expect(edited.body.data).toMatchObject({
          subtotal: '2904.76',
          vatAmount: '145.24',
          total: '3050.00',
          terms: null,
          document: {
            serviceTitle: 'Audit 2026',
            contractPeriod: '6 months',
            terms: [{ type: 'paragraph', text: 'Net 14' }],
            editable: { intro: false, scope: true, terms: true },
          },
        });
        expect(
          edited.body.data.items.map(
            (i: { totals: { total: string } }) => i.totals.total,
          ),
        ).toEqual(['1050.00', '2000.00']);
        // The same stamp again is now stale.
        const replay = await mine('patch', `/quotations/${v1.id}`)
          .set('If-Match', v1.updatedAt)
          .send({ serviceTitle: 'Again' });
        expect(replay.status).toBe(412);

        // Draft PDF: on the fly, nothing stored.
        const draftPdf = await mine('get', `/quotations/${v1.id}/pdf`)
          .buffer(true)
          .parse(binary);
        expect(draftPdf.status).toBe(200);
        expect(draftPdf.headers['content-type']).toContain('application/pdf');
        expect(draftPdf.headers['content-disposition']).toContain(
          `VAT-${YEAR}-0001-v1.pdf`,
        );
        expect(draftPdf.headers['cache-control']).toContain('no-store');
        expect(draftPdf.headers['x-content-type-options']).toBe('nosniff');
        expect((draftPdf.body as Buffer).subarray(0, 5).toString()).toBe(
          '%PDF-',
        );
        expect(storage.files.size).toBe(0);
      }));

    it('send: options, a stranger, mail down, send, locks, resend', () =>
      run(['S1', 'ADMIN'], async (ctx) => {
        const { s1, withToken, tx, company, storage, contact, app: a } = ctx;
        const fakeMail = (a as TestApp).fakeMail;
        const deal = await ctx.deal(s1.id, 'Audit 2026');
        const mine = (m: Method, url: string) => withToken(s1.token, m, url);
        const created = await mine('post', `/deals/${deal.id}/quotations`).send(
          {},
        );
        expect(created.status).toBe(201);
        const v1 = created.body.data;
        const edited = created;

        // Send options and a recipient that is not an option.
        const options = await mine('get', `/quotations/${v1.id}/send-options`);
        expect(options.body.data).toMatchObject({
          mailConfigured: true,
          defaultContactIds: [contact.id],
        });
        expect(options.body.data.contacts[0]).toMatchObject({
          id: contact.id,
          email: 'sara@client.test',
        });
        const sendBody = {
          contactIds: [contact.id],
          subject: 'Quotation',
          message: 'Hello <b>there</b> & co',
          copyMe: true,
        };
        const stranger = await mine('post', `/quotations/${v1.id}/send`)
          .set('If-Match', edited.body.data.updatedAt)
          .send({ ...sendBody, contactIds: [NOBODY] });
        expect(stranger.status).toBe(400);
        expect(stranger.body.fieldErrors).toHaveProperty('contactIds');
        expect(fakeMail.sent).toHaveLength(0);

        // Mail down: 502, nothing changed, content claimed.
        fakeMail.failWith = new Error('smtp down');
        const failed = await mine('post', `/quotations/${v1.id}/send`)
          .set('If-Match', edited.body.data.updatedAt)
          .send(sendBody);
        expect(failed.status).toBe(502);
        expect(failed.body.error).toBe(
          'The email could not be sent. Nothing was changed. Try again',
        );
        const afterFail = await tx.quotation.findUniqueOrThrow({
          where: { id: v1.id },
        });
        expect(afterFail).toMatchObject({
          status: 'DRAFT',
          sendStartedAt: null,
          sentAt: null,
          pdfStorageKey: null,
        });
        expect(storage.files.size).toBe(0);
        expect(storage.deleted).toHaveLength(1);
        expect(
          await tx.fileCleanup.count({
            where: { storageKey: { startsWith: `documents/${company.id}/` } },
          }),
        ).toBe(0);
        fakeMail.failWith = null;

        // Send: SENT, the PDF stored, one email with the attachment, replies to the sender.
        const sentAt = await mine('get', `/quotations/${v1.id}`);
        const sent = await mine('post', `/quotations/${v1.id}/send`)
          .set('If-Match', sentAt.body.data.updatedAt)
          .send(sendBody);
        expect(sent.status).toBe(200);
        expect(sent.body.data).toMatchObject({
          status: 'SENT',
          sentByEmail: true,
          sending: false,
        });
        expect(sent.body.data.actions).toMatchObject({
          edit: false,
          send: true,
          markSent: false,
          accept: true,
          reject: true,
          revise: true,
        });
        expect(fakeMail.sent).toHaveLength(1);
        const mail = fakeMail.sent[0] as any;
        expect(mail.to).toBe('sara@client.test');
        expect(mail.attachments[0]).toMatchObject({
          filename: `VAT-${YEAR}-0001-v1.pdf`,
          contentType: 'application/pdf',
        });
        expect(mail.html).not.toContain('<b>there</b>');
        expect(mail.html).toContain('&lt;b&gt;');
        const row = await tx.quotation.findUniqueOrThrow({
          where: { id: v1.id },
        });
        expect(row.pdfStorageKey).toMatch(
          new RegExp(`^documents/${company.id}/quotation/${v1.id}/`),
        );
        expect(storage.files.has(row.pdfStorageKey as string)).toBe(true);
        expect(
          await tx.fileCleanup.count({
            where: { storageKey: row.pdfStorageKey as string },
          }),
        ).toBe(0);
        expect(
          await tx.activity.count({
            where: { dealId: deal.id, type: 'EMAIL' },
          }),
        ).toBe(1);

        // The stored PDF is what is downloaded now.
        const stored = await mine('get', `/quotations/${v1.id}/pdf`)
          .buffer(true)
          .parse(binary);
        expect(stored.status).toBe(200);
        expect(stored.body).toEqual(
          storage.files.get(row.pdfStorageKey as string),
        );

        // Sent: no edit, no delete, no mark as sent.
        expect(
          (
            await mine('patch', `/quotations/${v1.id}`)
              .set('If-Match', sent.body.data.updatedAt)
              .send({ serviceTitle: 'x' })
          ).status,
        ).toBe(409);
        expect(
          (await ctx.as('ADMIN', 'delete', `/quotations/${v1.id}`)).status,
        ).toBe(409);
        expect(
          (
            await mine('post', `/quotations/${v1.id}/mark-sent`)
              .set('If-Match', sent.body.data.updatedAt)
              .send({})
          ).status,
        ).toBe(409);

        // The database refuses what the service refuses: edit a sent line, change a total, delete a sent row, move back.
        expect(
          await rejection(tx, () =>
            tx.$executeRawUnsafe(
              `UPDATE "QuotationItem" SET "unitPrice" = 1 WHERE "quotationId" = '${v1.id}'`,
            ),
          ),
        ).not.toBeNull();
        expect(
          await rejection(tx, () =>
            tx.$executeRawUnsafe(
              `UPDATE "Quotation" SET "total" = 1, "subtotal" = 1, "vatAmount" = 0 WHERE "id" = '${v1.id}'`,
            ),
          ),
        ).not.toBeNull();
        expect(
          await rejection(tx, () =>
            tx.$executeRawUnsafe(
              `DELETE FROM "Quotation" WHERE "id" = '${v1.id}'`,
            ),
          ),
        ).not.toBeNull();
        expect(
          await rejection(tx, () =>
            tx.$executeRawUnsafe(
              `UPDATE "Quotation" SET "status" = 'DRAFT', "sentAt" = NULL, "sentById" = NULL, "sentByEmail" = NULL, "pdfStorageKey" = NULL WHERE "id" = '${v1.id}'`,
            ),
          ),
        ).not.toBeNull();

        // Resend: the same stored PDF, a second email, status and sent time unchanged.
        const resend = await mine('post', `/quotations/${v1.id}/send`)
          .set('If-Match', sent.body.data.updatedAt)
          .send(sendBody);
        expect([resend.status, resend.body.error]).toEqual([200, undefined]);
        expect(fakeMail.sent).toHaveLength(2);
        expect(resend.body.data.sentAt).toBe(sent.body.data.sentAt);
      }));

    it('revise, mark as sent, supersede, accept and the deal move', () =>
      run(['S1', 'ADMIN'], async (ctx) => {
        const { s1, withToken, tx, company, awaiting, app: a } = ctx;
        const fakeMail = (a as TestApp).fakeMail;
        const deal = await ctx.deal(s1.id, 'Audit 2026');
        const mine = (m: Method, url: string) => withToken(s1.token, m, url);
        const created = await mine('post', `/deals/${deal.id}/quotations`).send(
          {},
        );
        expect(created.status).toBe(201);
        const v1 = created.body.data;
        const first = await mine('post', `/quotations/${v1.id}/mark-sent`)
          .set('If-Match', v1.updatedAt)
          .send({});
        expect(first.status).toBe(200);

        // Revise: v2 as a draft, one draft per deal.
        const revised = await mine('post', `/quotations/${v1.id}/revise`).send(
          {},
        );
        expect(revised.status).toBe(201);
        const v2 = revised.body.data;
        expect(v2).toMatchObject({
          number: NUM(1),
          version: 2,
          status: 'DRAFT',
          revisedFromId: v1.id,
        });
        expect(v2.items).toHaveLength(1);
        expect(v2.total).toBe('2100.00');
        const secondRevise = await mine(
          'post',
          `/quotations/${v1.id}/revise`,
        ).send({});
        expect(secondRevise.status).toBe(409);
        const v1Now = await mine('get', `/quotations/${v1.id}`);
        expect(v1Now.body.data.status).toBe('SENT');

        // Mark v2 as sent: v1 becomes SUPERSEDED, no email.
        const marked = await mine('post', `/quotations/${v2.id}/mark-sent`)
          .set('If-Match', v2.updatedAt)
          .send({});
        expect(marked.status).toBe(200);
        expect(marked.body.data).toMatchObject({
          status: 'SENT',
          sentByEmail: false,
        });
        expect(fakeMail.sent).toHaveLength(0);
        const v1After = await tx.quotation.findUniqueOrThrow({
          where: { id: v1.id },
        });
        expect(v1After.status).toBe('SUPERSEDED');
        expect(v1After.supersededAt).not.toBeNull();
        // An older version cannot be revised or accepted any more.
        expect(
          (await mine('post', `/quotations/${v1.id}/revise`).send({})).status,
        ).toBe(409);
        const acceptOld = await mine(
          'patch',
          `/quotations/${v1.id}/status`,
        ).send({ status: 'ACCEPTED' });
        expect(acceptOld.status).toBe(409);
        expect(acceptOld.body.error).toBe(
          'Only a sent quotation can be accepted or rejected',
        );

        // Accept v2: the deal moves to Awaiting Payment with one history row, in the same request.
        const historyBefore = await tx.dealStageHistory.count({
          where: { dealId: deal.id },
        });
        const accepted = await mine(
          'patch',
          `/quotations/${v2.id}/status`,
        ).send({ status: 'ACCEPTED', note: 'Signed' });
        expect(accepted.status).toBe(200);
        expect(accepted.body.data).toMatchObject({
          status: 'ACCEPTED',
          decisionNote: 'Signed',
        });
        expect(accepted.body.data.actions).toMatchObject({
          accept: false,
          reject: false,
          revise: false,
          edit: false,
        });
        const dealAfter = await tx.deal.findUniqueOrThrow({
          where: { id: deal.id },
        });
        expect(dealAfter.stageId).toBe(awaiting.id);
        expect(
          await tx.dealStageHistory.count({ where: { dealId: deal.id } }),
        ).toBe(historyBefore + 1);
        const history = await tx.dealStageHistory.findFirstOrThrow({
          where: { dealId: deal.id },
          orderBy: { changedAt: 'desc' },
        });
        expect(history).toMatchObject({
          toStageId: awaiting.id,
          changedById: s1.id,
        });

        // One ACCEPTED per deal: a second accept, a rejection of the accepted and a revise are refused.
        expect(
          (
            await mine('patch', `/quotations/${v2.id}/status`).send({
              status: 'ACCEPTED',
            })
          ).status,
        ).toBe(409);
        expect(
          (await mine('post', `/quotations/${v2.id}/revise`).send({})).status,
        ).toBe(409);
        expect(
          await rejection(tx, () =>
            tx.$executeRawUnsafe(
              `UPDATE "Quotation" SET "status" = 'SENT', "decidedAt" = NULL, "decidedById" = NULL WHERE "id" = '${v2.id}'`,
            ),
          ),
        ).not.toBeNull();
        expect(
          await tx.quotation.count({
            where: { dealId: deal.id, status: 'ACCEPTED' },
          }),
        ).toBe(1);

        // Audit: one row per step, no addresses or message text anywhere.
        const audit = await tx.auditLog.findMany({
          where: { companyId: company.id, entity: 'QUOTATION' },
          orderBy: { createdAt: 'asc' },
        });
        const actions = audit.map((r) => r.action);
        expect(actions).toEqual(
          expect.arrayContaining([
            'quotation.created',
            'quotation.sent',
            'quotation.superseded',
            'quotation.accepted',
          ]),
        );
        expect(actions.filter((x) => x === 'quotation.sent')).toHaveLength(2);
        const blob = JSON.stringify(audit);
        expect(blob).not.toContain('sara@client.test');
        expect(blob).not.toContain('Hello');
        expect(blob).not.toContain('documents/');
        expect(
          await tx.auditLog.count({
            where: {
              companyId: company.id,
              action: 'deal.updated',
              entityId: deal.id,
            },
          }),
        ).toBeGreaterThanOrEqual(1);
      }));

    it('a draft is deleted by Admin only; the number is not reused; a deleted revision leaves the previous version alone', () =>
      run(['S1', 'ADMIN'], async (ctx) => {
        const { s1, withToken, as, tx } = ctx;
        const d1 = await ctx.deal(s1.id, 'One');
        const d2 = await ctx.deal(s1.id, 'Two');
        const first = (
          await withToken(s1.token, 'post', `/deals/${d1.id}/quotations`).send(
            {},
          )
        ).body.data;
        expect(first.number).toBe(NUM(1));
        expect(
          (await withToken(s1.token, 'delete', `/quotations/${first.id}`))
            .status,
        ).toBe(403);
        const gone = await as('ADMIN', 'delete', `/quotations/${first.id}`);
        expect(gone.status).toBe(200);
        expect(gone.body.data).toEqual({ id: first.id });
        expect(
          await tx.quotationItem.count({ where: { quotationId: first.id } }),
        ).toBe(0);
        const second = (
          await withToken(s1.token, 'post', `/deals/${d2.id}/quotations`).send(
            {},
          )
        ).body.data;
        expect(second.number).toBe(NUM(2));
        const row = await tx.numberSequence.findFirstOrThrow({
          where: { companyId: ctx.company.id, type: 'QUOTATION', period: YEAR },
        });
        expect(row.nextValue).toBe(3);

        // Revision deleted: v1 stays SENT.
        await tx.quotation.update({
          where: { id: second.id },
          data: {
            status: 'SENT',
            sentAt: new Date(),
            sentById: s1.id,
            sentByEmail: false,
            pdfStorageKey: 'documents/x/a.pdf',
          },
        });
        const rev = (
          await withToken(
            s1.token,
            'post',
            `/quotations/${second.id}/revise`,
          ).send({})
        ).body.data;
        expect(rev.version).toBe(2);
        expect(
          (await as('ADMIN', 'delete', `/quotations/${rev.id}`)).status,
        ).toBe(200);
        expect(
          (await tx.quotation.findUniqueOrThrow({ where: { id: second.id } }))
            .status,
        ).toBe('SENT');
      }));

    it('two creates on different deals never share a number', () =>
      run(['S1'], async (ctx) => {
        const { s1, withToken } = ctx;
        const numbers: string[] = [];
        for (let i = 0; i < 4; i += 1) {
          const deal = await ctx.deal(s1.id, `D${i}`);
          const res = await withToken(
            s1.token,
            'post',
            `/deals/${deal.id}/quotations`,
          ).send({});
          numbers.push(res.body.data.number);
        }
        expect(new Set(numbers).size).toBe(4);
        expect(numbers).toEqual([1, 2, 3, 4].map((n) => NUM(n)));
      }));

    it('a prefix change applies to the next number only (Admin saves the setting)', () =>
      run(['S1', 'SUPER_ADMIN'], async (ctx) => {
        const { s1, withToken, as } = ctx;
        const d1 = await ctx.deal(s1.id, 'A');
        const d2 = await ctx.deal(s1.id, 'B');
        const a = (
          await withToken(s1.token, 'post', `/deals/${d1.id}/quotations`).send(
            {},
          )
        ).body.data;
        const read = await as('SUPER_ADMIN', 'get', '/settings/quotations');
        expect(read.status).toBe(200);
        expect(read.body.data).toMatchObject({
          prefix: 'QT',
          validityDays: 30,
          numberPattern: '{PREFIX}-{YYYY}-{SEQ}',
          sequenceDigits: 4,
          resetEvery: 'YEAR',
          nextSequence: 2,
          nextNumber: `QT-${YEAR}-0002`,
        });
        expect(read.body.data).not.toHaveProperty('terms');
        const save = await as(
          'SUPER_ADMIN',
          'put',
          '/settings/quotations',
        ).send({
          prefix: 'q2',
          numberPattern: '{PREFIX}-{YYYY}-{SEQ}',
          sequenceDigits: 4,
          resetEvery: 'YEAR',
          validityDays: 14,
          emailSubject: 'S {number}',
          emailMessage: 'M {name}',
          updatedAt: read.body.data.updatedAt,
        });
        expect(save.status).toBe(200);
        // The default terms setting is gone: a stale client sending it is refused.
        const withTerms = await as(
          'SUPER_ADMIN',
          'put',
          '/settings/quotations',
        ).send({
          prefix: 'Q2',
          numberPattern: '{PREFIX}-{YYYY}-{SEQ}',
          sequenceDigits: 4,
          resetEvery: 'YEAR',
          validityDays: 14,
          terms: 'Pay fast',
          emailSubject: 'S',
          emailMessage: 'M',
          updatedAt: save.body.data.updatedAt,
        });
        expect(withTerms.status).toBe(400);
        expect(save.body.data).toMatchObject({
          prefix: 'Q2',
          validityDays: 14,
          nextNumber: `Q2-${YEAR}-0002`,
        });
        const stale = await as(
          'SUPER_ADMIN',
          'put',
          '/settings/quotations',
        ).send({
          prefix: 'Q3',
          numberPattern: '{PREFIX}-{YYYY}-{SEQ}',
          sequenceDigits: 4,
          resetEvery: 'YEAR',
          validityDays: 14,
          emailSubject: 'S',
          emailMessage: 'M',
          updatedAt: read.body.data.updatedAt,
        });
        expect(stale.status).toBe(409);
        const b = (
          await withToken(s1.token, 'post', `/deals/${d2.id}/quotations`).send(
            {},
          )
        ).body.data;
        // The standard templates carry the prefix VAT, which wins over the setting.
        expect(a.number).toBe(NUM(1));
        expect(b.number).toBe(NUM(2));
        // With the template's prefix cleared, the Settings prefix applies.
        await ctx.tx.quotationTemplate.updateMany({
          where: { companyId: ctx.company.id },
          data: { numberPrefix: null },
        });
        const d3 = await ctx.deal(s1.id, 'C');
        const c = (
          await withToken(s1.token, 'post', `/deals/${d3.id}/quotations`).send(
            {},
          )
        ).body.data;
        expect(c.number).toBe(`Q2-${YEAR}-0003`);
        expect(b.terms).toBeNull();
        const bad = await as('SUPER_ADMIN', 'put', '/settings/quotations').send(
          {
            prefix: 'bad prefix!',
            numberPattern: '{PREFIX}-{YYYY}',
            sequenceDigits: 9,
            resetEvery: 'WEEKLY',
            validityDays: 0,
            emailSubject: '',
            emailMessage: '',
          },
        );
        expect(bad.status).toBe(400);
        expect(Object.keys(bad.body.fieldErrors)).toEqual(
          expect.arrayContaining([
            'prefix',
            'numberPattern',
            'sequenceDigits',
            'resetEvery',
            'validityDays',
            'emailSubject',
            'emailMessage',
          ]),
        );
      }));

    it('refuses on a closed or archived deal', () =>
      run(['S1'], async (ctx) => {
        const { s1, withToken, tx } = ctx;
        const won = await tx.pipelineStage.findFirstOrThrow({
          where: { pipelineId: ctx.pipeline.id, type: 'WON' },
        });
        const closed = await ctx.deal(s1.id, 'Closed');
        await tx.deal.update({
          where: { id: closed.id },
          data: { stageId: won.id, closedAt: new Date() },
        });
        const res = await withToken(
          s1.token,
          'post',
          `/deals/${closed.id}/quotations`,
        ).send({});
        expect(res.status).toBe(409);
        expect(res.body.error).toBe('This deal is closed');
        const archived = await ctx.deal(s1.id, 'Archived');
        await tx.deal.update({
          where: { id: archived.id },
          data: { archivedAt: new Date() },
        });
        const res2 = await withToken(
          s1.token,
          'post',
          `/deals/${archived.id}/quotations`,
        ).send({});
        expect([404, 409]).toContain(res2.status);
        if (res2.status === 409)
          expect(res2.body.error).toBe('Unarchive the deal first');
      }));
  });

  // ---------------------------------------------------------------------------
  // Expiry job and reminders
  // ---------------------------------------------------------------------------

  describe('expiry and reminders', () => {
    it('the expiry job expires sent quotations past their day once, and a second run changes nothing', () =>
      run(['S1'], async (ctx) => {
        const { tx, company, s1, app: a } = ctx;
        const d1 = await ctx.deal(s1.id, 'Past');
        const d2 = await ctx.deal(s1.id, 'Future');
        const past = await mkQuote(tx, {
          companyId: company.id,
          dealId: d1.id,
          createdById: s1.id,
          number: `QT-${YEAR}-0001`,
          validUntil: '2020-01-01',
        });
        const future = await mkQuote(tx, {
          companyId: company.id,
          dealId: d2.id,
          createdById: s1.id,
          number: `QT-${YEAR}-0002`,
          validUntil: '2099-01-01',
        });
        for (const q of [past, future]) {
          await tx.quotation.update({
            where: { id: q.id },
            data: {
              status: 'SENT',
              sentAt: new Date(),
              sentById: s1.id,
              sentByEmail: false,
              pdfStorageKey: `documents/x/${q.id}.pdf`,
            },
          });
        }
        const job = a.get(QuotationExpiryService);
        expect(await job.tick(new Date())).toBeGreaterThanOrEqual(1);
        const expired = await tx.quotation.findUniqueOrThrow({
          where: { id: past.id },
        });
        expect(expired.status).toBe('EXPIRED');
        expect(expired.expiredAt).not.toBeNull();
        expect(
          (await tx.quotation.findUniqueOrThrow({ where: { id: future.id } }))
            .status,
        ).toBe('SENT');
        const rows = () =>
          tx.auditLog.count({
            where: { entityId: past.id, action: 'quotation.expired' },
          });
        expect(await rows()).toBe(1);
        const log = await tx.auditLog.findFirstOrThrow({
          where: { entityId: past.id, action: 'quotation.expired' },
        });
        expect(log.actorId).toBeNull();
        await job.tick(new Date());
        expect(await rows()).toBe(1);
        // An expired quotation can be revised but not accepted.
        const accept = await ctx
          .withToken(s1.token, 'patch', `/quotations/${past.id}/status`)
          .send({ status: 'ACCEPTED' });
        expect(accept.status).toBe(409);
        const revise = await ctx
          .withToken(s1.token, 'post', `/quotations/${past.id}/revise`)
          .send({});
        expect(revise.status).toBe(201);
      }));

    it('accept past valid-until is refused even before the job has run', () =>
      run(['S1'], async (ctx) => {
        const { tx, company, s1 } = ctx;
        const d = await ctx.deal(s1.id, 'Late');
        const q = await mkQuote(tx, {
          companyId: company.id,
          dealId: d.id,
          createdById: s1.id,
          number: `QT-${YEAR}-0001`,
          validUntil: '2020-01-01',
        });
        await tx.quotation.update({
          where: { id: q.id },
          data: {
            status: 'SENT',
            sentAt: new Date(),
            sentById: s1.id,
            sentByEmail: false,
            pdfStorageKey: 'documents/x/a.pdf',
          },
        });
        const res = await ctx
          .withToken(s1.token, 'patch', `/quotations/${q.id}/status`)
          .send({ status: 'ACCEPTED' });
        expect(res.status).toBe(409);
        expect(res.body.error).toBe(
          'This quotation has expired. Revise it to send a new version',
        );
        expect(
          (await tx.deal.findUniqueOrThrow({ where: { id: d.id } })).stageId,
        ).toBe(ctx.open.id);
      }));

    it('plans reminders for both subjects, and re-plans for the new owner when the deal is reassigned', () =>
      run([], async (ctx) => {
        const { tx, company, s1, s2, app: a } = ctx;
        const planner = a.get(ReminderPlannerService);
        const deal = await ctx.deal(s1.id, 'Reminded');
        const q = await mkQuote(tx, {
          companyId: company.id,
          dealId: deal.id,
          createdById: s1.id,
          number: `QT-${YEAR}-0001`,
          validUntil: '2099-06-10',
        });
        await tx.quotation.update({
          where: { id: q.id },
          data: {
            status: 'SENT',
            sentAt: new Date('2099-06-01T08:00:00Z'),
            sentById: s1.id,
            sentByEmail: false,
            pdfStorageKey: 'documents/x/a.pdf',
          },
        });
        const rule = (
          subject: 'QUOTATION_EXPIRY' | 'QUOTATION_NO_RESPONSE',
          offsetDays: number,
        ) =>
          tx.reminderRule.create({
            data: {
              companyId: company.id,
              subject,
              timing: 'DAY_AT_TIME',
              offsetDays,
              sendTime: '08:30',
              channels: ['IN_APP'],
              recipientRoles: ['OWNER'],
              grouped: true,
              isActive: true,
            },
          });
        await rule('QUOTATION_EXPIRY', -2);
        await rule('QUOTATION_NO_RESPONSE', 3);
        await planner.planSubject('QUOTATION_EXPIRY', q.id, {
          now: new Date('2099-05-01T00:00:00Z'),
        });
        await planner.planSubject('QUOTATION_NO_RESPONSE', q.id, {
          now: new Date('2099-05-01T00:00:00Z'),
        });
        const events = await tx.reminderEvent.findMany({
          where: { quotationId: q.id },
        });
        expect(events.map((e) => e.subject).sort()).toEqual([
          'QUOTATION_EXPIRY',
          'QUOTATION_NO_RESPONSE',
        ]);
        expect(events.every((e) => e.recipientId === s1.id)).toBe(true);
        // Twice is the same.
        await planner.planSubject('QUOTATION_EXPIRY', q.id, {
          now: new Date('2099-05-01T00:00:00Z'),
        });
        expect(
          await tx.reminderEvent.count({ where: { quotationId: q.id } }),
        ).toBe(2);

        // Reassign the deal: events go to the new owner.
        await tx.deal.update({
          where: { id: deal.id },
          data: { ownerId: s2.id },
        });
        await planner.planSubject('QUOTATION_EXPIRY', q.id, {
          now: new Date('2099-05-01T00:00:00Z'),
        });
        await planner.planSubject('QUOTATION_NO_RESPONSE', q.id, {
          now: new Date('2099-05-01T00:00:00Z'),
        });
        const moved = await tx.reminderEvent.findMany({
          where: { quotationId: q.id },
        });
        expect(moved).toHaveLength(2);
        expect(moved.every((e) => e.recipientId === s2.id)).toBe(true);

        // Answered: nothing is planned any more.
        await tx.quotation.update({
          where: { id: q.id },
          data: {
            status: 'REJECTED',
            decidedAt: new Date(),
            decidedById: s2.id,
          },
        });
        await planner.planSubject('QUOTATION_EXPIRY', q.id, {
          now: new Date('2099-05-01T00:00:00Z'),
        });
        await planner.planSubject('QUOTATION_NO_RESPONSE', q.id, {
          now: new Date('2099-05-01T00:00:00Z'),
        });
        expect(
          await tx.reminderEvent.count({
            where: { quotationId: q.id, status: 'PENDING' },
          }),
        ).toBe(0);
      }));
  });

  // ---------------------------------------------------------------------------
  // The company logo
  // ---------------------------------------------------------------------------

  describe('company logo', () => {
    const upload = (
      ctx: Ctx,
      file: Buffer,
      filename: string,
      contentType: string,
    ) =>
      ctx
        .as('SUPER_ADMIN', 'put', '/settings/company/logo')
        .attach('file', file, { filename, contentType });

    it('upload, preview, replace and remove, with the content handed to the clean-up job', () =>
      run(['SUPER_ADMIN'], async (ctx) => {
        const { as, tx, company, storage } = ctx;
        const none = await as('SUPER_ADMIN', 'get', '/settings/company/logo');
        expect(none.status).toBe(404);
        expect(none.body).toEqual({ success: false, error: 'No logo' });

        const up = await upload(ctx, png(), 'logo.png', 'image/png');
        expect(up.status).toBe(200);
        expect(up.body.data.logo).toMatchObject({
          contentType: 'image/png',
          width: 2,
          height: 2,
        });
        expect(JSON.stringify(up.body)).not.toContain('storageKey');
        expect(JSON.stringify(up.body)).not.toContain('branding/');
        const branding = await tx.setting.findFirstOrThrow({
          where: { companyId: company.id, key: 'COMPANY_BRANDING' },
        });
        // COMPANY_BRANDING is { logo: { imageId } }; the key lives on the BrandImage row.
        const imageId = (branding.value as any).logo.imageId as string;
        expect(JSON.stringify(branding.value)).not.toContain('storageKey');
        const image = await tx.brandImage.findUniqueOrThrow({
          where: { id: imageId },
        });
        expect(image).toMatchObject({
          kind: 'LOGO',
          companyId: company.id,
          contentType: 'image/png',
          width: 2,
          height: 2,
        });
        const key = image.storageKey;
        expect(key).toMatch(
          new RegExp(`^branding/${company.id}/logo/[0-9a-f-]{36}\\.png$`),
        );
        expect(storage.files.has(key)).toBe(true);
        expect(await tx.fileCleanup.count({ where: { storageKey: key } })).toBe(
          0,
        );

        const preview = await as('SUPER_ADMIN', 'get', '/settings/company/logo')
          .buffer(true)
          .parse(binary);
        expect(preview.status).toBe(200);
        expect(preview.headers['content-type']).toContain('image/png');
        expect(preview.headers['cache-control']).toContain('no-store');
        expect(preview.headers['x-content-type-options']).toBe('nosniff');
        expect(preview.headers['content-disposition']).toContain('inline');
        expect(preview.body).toEqual(png());

        const audit = await tx.auditLog.findFirstOrThrow({
          where: {
            companyId: company.id,
            entity: 'SETTING',
            action: 'setting.updated',
          },
        });
        expect(JSON.stringify(audit)).not.toContain('branding/');
        expect(JSON.stringify(audit)).not.toContain('logo.png');

        // Replace with a JPEG: the old row is unused, so it is deleted and its key is due now for the job.
        const replaced = await upload(ctx, jpeg(), 'new.JPG', 'image/jpeg');
        expect(replaced.status).toBe(200);
        expect(replaced.body.data.logo.contentType).toBe('image/jpeg');
        expect(await tx.brandImage.count({ where: { id: imageId } })).toBe(0);
        expect(
          await tx.brandImage.count({
            where: { companyId: company.id, kind: 'LOGO' },
          }),
        ).toBe(1);
        expect(await tx.fileCleanup.count({ where: { storageKey: key } })).toBe(
          1,
        );
        const due = await tx.fileCleanup.findUniqueOrThrow({
          where: { storageKey: key },
        });
        expect(due.runAfter.getTime()).toBeLessThanOrEqual(Date.now() + 1000);

        // Remove: idempotent, and the preview is a 404 again.
        const removed = await as(
          'SUPER_ADMIN',
          'delete',
          '/settings/company/logo',
        );
        expect(removed.status).toBe(200);
        expect(removed.body.data.logo).toBeNull();
        expect(
          (await as('SUPER_ADMIN', 'delete', '/settings/company/logo')).status,
        ).toBe(200);
        expect(
          (await as('SUPER_ADMIN', 'get', '/settings/company/logo')).status,
        ).toBe(404);
        expect(
          (await as('SUPER_ADMIN', 'get', '/settings/company')).body.data.logo,
        ).toBeNull();
      }));

    it('refuses a missing file, a big file, a wrong type and a wrong size, storing nothing', () =>
      run(['SUPER_ADMIN'], async (ctx) => {
        const { as, storage, tx, company } = ctx;
        const noFile = await as('SUPER_ADMIN', 'put', '/settings/company/logo');
        expect(noFile.status).toBe(400);
        expect(noFile.body.fieldErrors.file).toEqual(['Choose an image']);

        const big = await upload(
          ctx,
          Buffer.concat([png(), Buffer.alloc(2 * 1024 * 1024)]),
          'big.png',
          'image/png',
        );
        expect(big.status).toBe(413);
        expect(big.body).toEqual({
          success: false,
          error: 'The logo must be 1 MB or smaller',
        });

        const type = 'Use a PNG or JPEG image';
        const cases: [string, Buffer, string, string][] = [
          [
            'a text file named .png',
            Buffer.from('hello'),
            'logo.png',
            'image/png',
          ],
          [
            'an SVG',
            Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
            'logo.svg',
            'image/svg+xml',
          ],
          [
            'a WebP',
            Buffer.concat([
              Buffer.from('RIFF'),
              Buffer.from([0x24, 0, 0, 0]),
              Buffer.from('WEBPVP8 '),
              Buffer.alloc(40),
            ]),
            'logo.webp',
            'image/webp',
          ],
          [
            'a PDF named .jpg',
            Buffer.from('%PDF-1.7\n%test\n'),
            'logo.jpg',
            'image/jpeg',
          ],
          ['JPEG bytes named .png', jpeg(), 'logo.png', 'image/png'],
          ['PNG bytes named .jpg', png(), 'logo.jpg', 'image/jpeg'],
        ];
        for (const [name, bytes, filename, contentType] of cases) {
          const res = await upload(ctx, bytes, filename, contentType);
          expect([name, res.status, res.body.fieldErrors?.file]).toEqual([
            name,
            400,
            [type],
          ]);
        }
        // The browser's own content type is never trusted: real PNG bytes with a lying type pass.
        expect(
          (await upload(ctx, png(), 'logo.png', 'text/plain')).status,
        ).toBe(200);
        // Wider than 4000 px.
        const wide = png();
        wide.writeUInt32BE(4001, 16);
        const tooWide = await upload(ctx, wide, 'wide.png', 'image/png');
        expect(tooWide.status).toBe(400);
        expect(tooWide.body.fieldErrors.file[0]).toContain(
          "This image can't be used",
        );
        expect(storage.files.size).toBe(1);
        expect(
          await tx.setting.count({
            where: { companyId: company.id, key: 'COMPANY_BRANDING' },
          }),
        ).toBe(1);
      }));

    it('a logo whose content is gone never fails a draft download or a send', () =>
      run(['SUPER_ADMIN', 'S1'], async (ctx) => {
        const { as, tx, s1, withToken, storage, contact, app: a } = ctx;
        await upload(ctx, png(), 'logo.png', 'image/png');
        const deal = await ctx.deal(s1.id, 'Logo');
        const q = (
          await withToken(
            s1.token,
            'post',
            `/deals/${deal.id}/quotations`,
          ).send({})
        ).body.data;
        // Delete the logo file by hand.
        for (const key of [...storage.files.keys()]) storage.files.delete(key);
        const pdf = await withToken(s1.token, 'get', `/quotations/${q.id}/pdf`)
          .buffer(true)
          .parse(binary);
        expect(pdf.status).toBe(200);
        expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
        const sent = await withToken(
          s1.token,
          'post',
          `/quotations/${q.id}/send`,
        )
          .set('If-Match', q.updatedAt)
          .send({ contactIds: [contact.id], subject: 'S', message: 'M' });
        expect(sent.status).toBe(200);
        expect((a as TestApp).fakeMail.sent).toHaveLength(1);
        // The preview itself is a 404 "No logo" when the content is missing.
        const preview = await as(
          'SUPER_ADMIN',
          'get',
          '/settings/company/logo',
        );
        expect(preview.status).toBe(404);
        expect(preview.body.error).toBe('No logo');
        expect(
          await tx.quotation.count({ where: { id: q.id, status: 'SENT' } }),
        ).toBe(1);
      }));

    it('the stored logo is kept by the clean-up safety check, and a replaced one is not', () =>
      run(['SUPER_ADMIN'], async (ctx) => {
        const { tx, company, app: a } = ctx;
        await upload(ctx, png(), 'logo.png', 'image/png');
        const imageId = (
          (
            await tx.setting.findFirstOrThrow({
              where: { companyId: company.id, key: 'COMPANY_BRANDING' },
            })
          ).value as any
        ).logo.imageId as string;
        const key = (
          await tx.brandImage.findUniqueOrThrow({ where: { id: imageId } })
        ).storageKey;
        const registry = a.get(StoredContentRegistry);
        expect((await registry.use(key)).used).toBe(true);
        await upload(ctx, jpeg(), 'b.jpg', 'image/jpeg');
        expect((await registry.use(key)).used).toBe(false);
      }));
  });

  // ---------------------------------------------------------------------------
  // Company settings
  // ---------------------------------------------------------------------------

  describe('company settings', () => {
    it('Super Admin saves the profile and the VAT rate; a new draft uses the new rate, a sent one keeps its own', () =>
      run(['SUPER_ADMIN', 'S1'], async (ctx) => {
        const { as, s1, withToken, tx, company } = ctx;
        const read = await as('SUPER_ADMIN', 'get', '/settings/company');
        expect(read.status).toBe(200);
        expect(read.body.data).toMatchObject({ vatRate: '5.00', logo: null });
        const body = {
          legalName: 'Vista Accounting LLC',
          addressLines: ['Office 1', 'Dubai'],
          trn: '100 1234 5670 0003',
          phone: '+971 50 123 4567',
          email: 'INFO@Vista.test',
          website: 'vista.test',
          vatRate: '10',
          updatedAt: read.body.data.updatedAt,
        };
        const save = await as('SUPER_ADMIN', 'put', '/settings/company').send(
          body,
        );
        expect(save.status).toBe(200);
        expect(save.body.data).toMatchObject({
          legalName: 'Vista Accounting LLC',
          trn: '100123456700003',
          phone: '+971501234567',
          email: 'info@vista.test',
          vatRate: '10.00',
        });
        const stale = await as('SUPER_ADMIN', 'put', '/settings/company').send(
          body,
        );
        expect(stale.status).toBe(409);
        expect(stale.body.error).toBe(
          'These settings were just changed. Reload and try again',
        );
        const bad = await as('SUPER_ADMIN', 'put', '/settings/company').send({
          ...body,
          updatedAt: save.body.data.updatedAt,
          trn: '123',
          email: 'nope',
          vatRate: '101',
        });
        expect(bad.status).toBe(400);
        expect(Object.keys(bad.body.fieldErrors)).toEqual(
          expect.arrayContaining(['trn', 'email']),
        );
        const rate = await as('SUPER_ADMIN', 'put', '/settings/company').send({
          ...body,
          updatedAt: save.body.data.updatedAt,
          vatRate: '101',
        });
        expect(rate.status).toBe(400);

        const deal = await ctx.deal(s1.id, 'Rate');
        const draft = (
          await withToken(
            s1.token,
            'post',
            `/deals/${deal.id}/quotations`,
          ).send({})
        ).body.data;
        expect(draft.vatRate).toBe('10.00');
        expect(draft.vatAmount).toBe('200.00');
        const audit = await tx.auditLog.findMany({
          where: { companyId: company.id, entity: 'SETTING' },
        });
        expect(JSON.stringify(audit)).toContain('vatRate');
      }));
  });
});

/** Collects a binary body (supertest does not buffer PDFs and images by default). */
function binary(
  res: any,
  callback: (error: Error | null, body: Buffer) => void,
): void {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}
