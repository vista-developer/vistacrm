/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unnecessary-type-assertion */
import type { INestApplication } from '@nestjs/common';
import { Readable } from 'node:stream';
import { crc32, deflateSync } from 'node:zlib';
import request from 'supertest';
import type { App } from 'supertest/types';
import { BUILT_IN_ROLES } from '../prisma/seed/built-in-roles';
import { companyDay } from '../src/common/company-time';
import { PermissionModule } from '../src/generated/prisma/client';
import { PUPPETEER_LOADER } from '../src/pdf/chromium-pool';
import { StorageFileMissingError } from '../src/storage/storage.types';
import {
  createTestApp,
  login,
  mkBuiltInRole,
  mkLoginUserIn,
  TestApp,
} from './helpers/app';
import {
  disconnect,
  mkCompany,
  rejection,
  Tx,
  uid,
  withRollback,
} from './helpers/db';
import { FakeChromium } from './helpers/fake-chromium';

const FORBIDDEN = {
  success: false,
  error: 'You do not have permission to do this.',
};
const NOBODY = '00000000-0000-4000-8000-000000000000';
const TODAY = companyDay(new Date(), 'Asia/Dubai');
const YEAR = TODAY.slice(0, 4);
const MONTH = TODAY.slice(5, 7);
const ROLE_CODES = BUILT_IN_ROLES.map((r) => r.code);
const ADMINS = ['SUPER_ADMIN', 'ADMIN'];
const FOUR = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'SALES'];

// --- an in-memory file store ----------------------------------------------------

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

/** A real 2 x 2 PNG; `width`/`height` rewrite the header only (the size checks read nothing else). */
function png(width = 2, height = 2, padding = 0): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(2, 0);
  header.writeUInt32BE(2, 4);
  header[8] = 8;
  header[9] = 6;
  const row = Buffer.from([0, 255, 0, 0, 255, 0, 0, 255, 0, 0, 0, 0]);
  const bytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat([row, row]))),
    chunk('IEND', Buffer.alloc(0)),
    Buffer.alloc(padding),
  ]);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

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

function binary(
  res: any,
  callback: (error: Error | null, body: Buffer) => void,
): void {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

// --- the world ----------------------------------------------------------------

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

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
  await stage('Awaiting Payment', 2, 'OPEN', 90, 'AWAITING_PAYMENT');
  await stage('Won', 3, 'WON', 100);
  await stage('Lost', 4, 'LOST', 0);
  return { pipeline, open };
}

async function mkDealRow(
  tx: Tx,
  o: {
    companyId: string;
    ownerId: string;
    accountId: string;
    contactId: string | null;
    pipelineId: string;
    stageId: string;
    title: string;
  },
) {
  return tx.deal.create({
    data: {
      companyId: o.companyId,
      ownerId: o.ownerId,
      createdById: o.ownerId,
      title: o.title,
      accountId: o.accountId,
      primaryContactId: o.contactId,
      pipelineId: o.pipelineId,
      stageId: o.stageId,
      currency: 'AED',
      billingInterval: 'MONTHLY',
      amount: '2000.00',
      vatMode: 'ADDED',
      vatRate: '5.00',
      netAmount: '2000.00',
      vatAmount: '100.00',
    },
  });
}

/** A company with one user per built-in role, S1 (Sales) and a second company with its own admin. */
async function setup(tx: Tx, need: string[]) {
  const company = await mkCompany(tx);
  const storage = new MemoryStorage();
  const chromium = new FakeChromium();
  const app = await createTestApp(tx, {
    storage,
    overrides: [{ provide: PUPPETEER_LOADER, useValue: chromium.loader }],
  });
  const roles: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  const users: Record<string, string> = {};
  for (const def of BUILT_IN_ROLES) {
    roles[def.code] = (await mkBuiltInRole(tx, company.id, def)).id;
  }
  const mk = async (code: string, wanted: string, extra = {}) => {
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
  const s1 = await mk('SALES', 'S1');
  const s2 = await mk('SALES', 'S2');

  const http = request(app.getHttpServer() as App);
  const as = (code: string, method: Method, url: string) =>
    http[method](url).set('Authorization', `Bearer ${tokens[code]}`);
  const withToken = (token: string, method: Method, url: string) =>
    http[method](url).set('Authorization', `Bearer ${token}`);

  const { pipeline, open } = await mkPipeline(tx, company.id);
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
  const deal = (ownerId: string, title: string) =>
    mkDealRow(tx, {
      companyId: company.id,
      ownerId,
      accountId: account.id,
      contactId: contact.id,
      pipelineId: pipeline.id,
      stageId: open.id,
      title,
    });

  // Another company with its own admin, template set and image.
  const other = await mkCompany(tx);
  const otherRole = await mkBuiltInRole(tx, other.id, BUILT_IN_ROLES[1]);
  const otherUser = await mkLoginUserIn(tx, other.id, otherRole.id);
  const otherToken = (await login(app, otherUser.email)).accessToken;

  return {
    tx,
    app,
    storage,
    chromium,
    company,
    other,
    otherToken,
    roles,
    users,
    tokens,
    s1,
    s2,
    http,
    as,
    withToken,
    contact,
    deal,
  };
}
type Ctx = Awaited<ReturnType<typeof setup>>;

describe('quotation templates (db)', () => {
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

  /** POST /quotation-templates as Admin: also adds the two standard templates (ensureDefault). */
  async function newTemplate(ctx: Ctx, name = `Mine ${uid()}`, token?: string) {
    const res = token
      ? await ctx
          .withToken(token, 'post', '/quotation-templates')
          .send({ name })
      : await ctx.as('ADMIN', 'post', '/quotation-templates').send({ name });
    expect(res.status).toBe(201);
    return res.body.data;
  }

  async function templates(ctx: Ctx, view = 'ACTIVE') {
    const res = await ctx.as(
      'ADMIN',
      'get',
      `/quotation-templates?view=${view}&limit=100`,
    );
    expect(res.status).toBe(200);
    return res.body.data.items as {
      id: string;
      name: string;
      isDefault: boolean;
      archived: boolean;
    }[];
  }

  async function upload(
    ctx: Ctx,
    kind: string,
    file: Buffer,
    filename = 'image.png',
    code = 'ADMIN',
  ) {
    return ctx
      .as(code, 'post', `/brand-images?kind=${kind}`)
      .attach('file', file, { filename });
  }

  async function putCover(ctx: Ctx, tpl: any, imageId: string | null) {
    const res = await ctx
      .as('ADMIN', 'patch', `/quotation-templates/${tpl.id}`)
      .set('If-Match', tpl.updatedAt)
      .send({ images: { cover: imageId } });
    expect(res.status).toBe(200);
    return res.body.data;
  }

  // ---------------------------------------------------------------------------
  // Authorization
  // ---------------------------------------------------------------------------

  describe('guard per built-in role', () => {
    type Row = [string, Method, string, string[]];
    const routes: Row[] = [
      ['list', 'get', '/quotation-templates', ADMINS],
      ['options', 'get', '/quotation-templates/options', FOUR],
      ['preview', 'post', '/quotation-templates/preview', ADMINS],
      ['create', 'post', '/quotation-templates', ADMINS],
      ['detail', 'get', `/quotation-templates/${NOBODY}`, ADMINS],
      ['edit', 'patch', `/quotation-templates/${NOBODY}`, ADMINS],
      ['duplicate', 'post', `/quotation-templates/${NOBODY}/duplicate`, ADMINS],
      [
        'make default',
        'post',
        `/quotation-templates/${NOBODY}/make-default`,
        ADMINS,
      ],
      ['archive', 'post', `/quotation-templates/${NOBODY}/archive`, ADMINS],
      ['unarchive', 'post', `/quotation-templates/${NOBODY}/unarchive`, ADMINS],
      ['list images', 'get', '/brand-images', ADMINS],
      ['upload image', 'post', '/brand-images?kind=COVER', ADMINS],
      ['image content', 'get', `/brand-images/${NOBODY}/content`, ADMINS],
      ['delete image', 'delete', `/brand-images/${NOBODY}`, ADMINS],
      ['apply template', 'put', `/quotations/${NOBODY}/template`, FOUR],
      ['create from deal', 'post', `/deals/${NOBODY}/quotations`, FOUR],
      // The logo keeps SETTINGS configure: Admin has no such right.
      ['upload logo', 'put', '/settings/company/logo', ['SUPER_ADMIN']],
      ['remove logo', 'delete', '/settings/company/logo', ['SUPER_ADMIN']],
    ];

    it('401 without a token on every route', () =>
      run([], async ({ http }) => {
        for (const [, method, url] of routes) {
          const res = await http[method](url);
          expect([method, url, res.status]).toEqual([method, url, 401]);
        }
      }));

    it.each(ROLE_CODES)('%s passes or gets 403 exactly as planned', (code) =>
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

    it('Sales (QUOTATIONS create, no configure) reads options and creates, but cannot open or change templates', () =>
      run(['ADMIN', 'S1'], async (ctx) => {
        const { withToken, s1, tx, company } = ctx;
        const tpl = await newTemplate(ctx);
        const options = await withToken(
          s1.token,
          'get',
          '/quotation-templates/options',
        );
        expect(options.status).toBe(200);
        const body = options.body.data as Record<string, unknown>[];
        expect(body.map((o) => Object.keys(o).sort())).toEqual(
          body.map(() => ['description', 'id', 'isDefault', 'name']),
        );
        expect(body.find((o) => o.id === tpl.id)).toBeDefined();
        for (const [method, url] of [
          ['get', `/quotation-templates/${tpl.id}`],
          ['patch', `/quotation-templates/${tpl.id}`],
          ['get', '/quotation-templates'],
          ['get', '/brand-images'],
        ] as [Method, string][]) {
          expect((await withToken(s1.token, method, url).send({})).status).toBe(
            403,
          );
        }
        const deal = await ctx.deal(s1.id, 'D');
        const created = await withToken(
          s1.token,
          'post',
          `/deals/${deal.id}/quotations`,
        ).send({
          templateId: tpl.id,
        });
        expect(created.status).toBe(201);
        expect(
          (
            await tx.quotation.findUniqueOrThrow({
              where: { id: created.body.data.id },
            })
          ).templateId,
        ).toBe(tpl.id);
        expect(
          await tx.quotation.count({ where: { companyId: company.id } }),
        ).toBe(1);
      }));

    it('a custom role with QUOTATIONS configure but no create can manage templates, but options is 403', () =>
      run([], async (ctx) => {
        const { tx, company, app: a } = ctx;
        const role = await tx.companyRole.create({
          data: {
            companyId: company.id,
            code: `C_${uid().toUpperCase()}`,
            name: `C ${uid()}`,
          },
        });
        await tx.rolePermission.createMany({
          data: Object.values(PermissionModule).map((module) => ({
            companyId: company.id,
            roleId: role.id,
            module,
            scope: 'COMPANY' as const,
            canView: module === 'QUOTATIONS',
            canConfigure: module === 'QUOTATIONS',
          })),
        });
        const user = await mkLoginUserIn(tx, company.id, role.id);
        const token = (await login(a, user.email)).accessToken;
        expect(
          (await ctx.withToken(token, 'get', '/quotation-templates')).status,
        ).toBe(200);
        expect(
          (await ctx.withToken(token, 'get', '/quotation-templates/options'))
            .status,
        ).toBe(403);
      }));

    it('PUT /quotations/:id/template follows the edit scope: Sales only on a quotation of an own deal', () =>
      run(['ADMIN', 'S1', 'S2'], async (ctx) => {
        const { withToken, s1, s2 } = ctx;
        const tpl = await newTemplate(ctx);
        const deal = await ctx.deal(s1.id, 'D');
        const q = (
          await withToken(
            s1.token,
            'post',
            `/deals/${deal.id}/quotations`,
          ).send({})
        ).body.data;
        const other = await withToken(
          s2.token,
          'put',
          `/quotations/${q.id}/template`,
        )
          .set('If-Match', q.updatedAt)
          .send({ templateId: tpl.id });
        expect(other.status).toBe(404);
        expect(other.body).toEqual({
          success: false,
          error: 'Quotation not found',
        });
        const own = await withToken(
          s1.token,
          'put',
          `/quotations/${q.id}/template`,
        )
          .set('If-Match', q.updatedAt)
          .send({ templateId: tpl.id });
        expect(own.status).toBe(200);
        expect(own.body.data.document.template).toMatchObject({ id: tpl.id });
      }));
  });

  // ---------------------------------------------------------------------------
  // Tenancy
  // ---------------------------------------------------------------------------

  describe("another company's ids", () => {
    it('give 404 on every template and image route, and are never listed', () =>
      run(['ADMIN'], async (ctx) => {
        const { as, otherToken, withToken, tx, storage } = ctx;
        const theirs = await newTemplate(ctx, 'Theirs', otherToken);
        const img = await withToken(
          otherToken,
          'post',
          '/brand-images?kind=COVER',
        ).attach('file', png(), { filename: 'c.png' });
        expect(img.status).toBe(201);
        const imageId = img.body.data.id as string;

        const tplMissing = { success: false, error: 'Template not found' };
        for (const [method, url] of [
          ['get', `/quotation-templates/${theirs.id}`],
          ['post', `/quotation-templates/${theirs.id}/duplicate`],
          ['post', `/quotation-templates/${theirs.id}/make-default`],
          ['post', `/quotation-templates/${theirs.id}/archive`],
          ['post', `/quotation-templates/${theirs.id}/unarchive`],
        ] as [Method, string][]) {
          // These three take an empty body; a name would be refused before the lookup.
          const empty = /\/(make-default|archive|unarchive)$/.test(url);
          const res = await as('ADMIN', method, url).send(
            empty ? {} : { name: 'X' },
          );
          expect([method, url, res.status, res.body]).toEqual([
            method,
            url,
            404,
            tplMissing,
          ]);
        }
        const patch = await as(
          'ADMIN',
          'patch',
          `/quotation-templates/${theirs.id}`,
        )
          .set('If-Match', theirs.updatedAt)
          .send({ name: 'Hijack' });
        expect(patch.status).toBe(404);
        expect(patch.body).toEqual(tplMissing);

        const imgMissing = { success: false, error: 'Image not found' };
        const content = await as(
          'ADMIN',
          'get',
          `/brand-images/${imageId}/content`,
        );
        expect([content.status, content.body]).toEqual([404, imgMissing]);
        const del = await as('ADMIN', 'delete', `/brand-images/${imageId}`);
        expect([del.status, del.body]).toEqual([404, imgMissing]);

        // Never listed.
        await newTemplate(ctx, 'Mine');
        expect((await templates(ctx)).map((t) => t.id)).not.toContain(
          theirs.id,
        );
        const images = await as('ADMIN', 'get', '/brand-images');
        expect(images.body.data.items).toEqual([]);
        expect(images.body.data.total).toBe(0);
        expect(
          (await tx.brandImage.findUniqueOrThrow({ where: { id: imageId } }))
            .companyId,
        ).not.toBe(ctx.company.id);
        expect(storage.files.size).toBe(1);

        // Using their image or template from here is a field error, not a leak.
        const mine = await newTemplate(ctx);
        const use = await as(
          'ADMIN',
          'patch',
          `/quotation-templates/${mine.id}`,
        )
          .set('If-Match', mine.updatedAt)
          .send({ images: { cover: imageId } });
        expect(use.status).toBe(400);
        expect(use.body.fieldErrors).toHaveProperty(['images.cover']);
        const deal = await ctx.deal(ctx.s1.id, 'D');
        const create = await as(
          'ADMIN',
          'post',
          `/deals/${deal.id}/quotations`,
        ).send({
          templateId: theirs.id,
        });
        expect(create.status).toBe(400);
        expect(create.body.fieldErrors.templateId).toEqual([
          'Choose an active template',
        ]);
        expect(
          await tx.quotation.count({ where: { companyId: ctx.company.id } }),
        ).toBe(0);
      }));

    it('a quotation cannot switch to another company template', () =>
      run(['ADMIN', 'S1'], async (ctx) => {
        const { withToken, s1, otherToken } = ctx;
        const theirs = await newTemplate(ctx, 'Theirs', otherToken);
        const deal = await ctx.deal(s1.id, 'D');
        const q = (
          await withToken(
            s1.token,
            'post',
            `/deals/${deal.id}/quotations`,
          ).send({})
        ).body.data;
        const res = await withToken(
          s1.token,
          'put',
          `/quotations/${q.id}/template`,
        )
          .set('If-Match', q.updatedAt)
          .send({ templateId: theirs.id });
        expect(res.status).toBe(400);
        expect(res.body.fieldErrors.templateId).toEqual([
          'Choose an active template',
        ]);
      }));
  });

  // ---------------------------------------------------------------------------
  // Validation, the envelope, If-Match
  // ---------------------------------------------------------------------------

  describe('validation, envelope and If-Match', () => {
    it('answers { success, data } and field messages; the first create adds the two standard templates', () =>
      run(['ADMIN'], async (ctx) => {
        const { as } = ctx;
        expect((await templates(ctx)).length).toBe(0);
        const created = await as('ADMIN', 'post', '/quotation-templates').send({
          name: '  My   plan  ',
          description: 'x',
        });
        expect(created.status).toBe(201);
        expect(created.body.success).toBe(true);
        expect(created.body.data).toMatchObject({
          name: 'My plan',
          isDefault: false,
          archived: false,
          pricingStyle: 'SIMPLE',
        });
        const list = await templates(ctx);
        expect(list.map((t) => t.name).sort()).toEqual([
          'AML Compliance',
          'Accounting, VAT and Corporate Tax',
          'My plan',
        ]);
        expect(list.filter((t) => t.isDefault).map((t) => t.name)).toEqual([
          'Accounting, VAT and Corporate Tax',
        ]);
        // Repeating ensureDefault adds nothing.
        await newTemplate(ctx);
        expect((await templates(ctx)).length).toBe(4);

        const bad = await as('ADMIN', 'post', '/quotation-templates').send({
          name: '',
        });
        expect(bad.status).toBe(400);
        expect(bad.body.success).toBe(false);
        expect(bad.body.fieldErrors).toHaveProperty('name');
        expect(
          (
            await as('ADMIN', 'post', '/quotation-templates').send({
              name: 'a',
              extra: 1,
            })
          ).status,
        ).toBe(400);
        expect(
          (await as('ADMIN', 'get', '/quotation-templates?limit=101')).status,
        ).toBe(400);
        expect(
          (await as('ADMIN', 'get', '/quotation-templates?view=ALL')).status,
        ).toBe(400);
        expect(
          (await as('ADMIN', 'get', '/quotation-templates/not-a-uuid')).status,
        ).toBe(400);
        const dup = await as('ADMIN', 'post', '/quotation-templates').send({
          name: 'MY PLAN',
        });
        expect(dup.status).toBe(409);
        expect(dup.body.error).toBe('A template with this name already exists');
      }));

    it('PATCH: 428 without If-Match, 412 when stale; rejects bad prefix, colour, pricing style and content with paths', () =>
      run(['ADMIN'], async (ctx) => {
        const { as } = ctx;
        const tpl = await newTemplate(ctx);
        const patch = () =>
          as('ADMIN', 'patch', `/quotation-templates/${tpl.id}`);
        const none = await patch().send({ name: 'Renamed' });
        expect(none.status).toBe(428);
        expect(none.body.error).toBe('Reload and try again');
        const stale = await patch()
          .set('If-Match', '2020-01-01T00:00:00.000Z')
          .send({ name: 'Renamed' });
        expect(stale.status).toBe(412);
        expect(stale.body.error).toBe(
          'This template was just changed. Reload and try again',
        );
        const ok = await patch()
          .set('If-Match', tpl.updatedAt)
          .send({ name: 'Renamed' });
        expect(ok.status).toBe(200);
        expect(ok.body.data.name).toBe('Renamed');
        const replay = await patch()
          .set('If-Match', tpl.updatedAt)
          .send({ name: 'Again' });
        expect(replay.status).toBe(412);
        const v = ok.body.data.updatedAt as string;

        const bad = await patch().set('If-Match', v).send({
          numberPrefix: 'too long prefix!',
          primaryColor: '#12345',
          pricingStyle: 'X',
        });
        expect(bad.status).toBe(400);
        expect(Object.keys(bad.body.fieldErrors)).toEqual(
          expect.arrayContaining([
            'numberPrefix',
            'primaryColor',
            'pricingStyle',
          ]),
        );
        expect(bad.body.fieldErrors.primaryColor).toEqual([
          'Enter a colour like #1E9E4F',
        ]);

        const content = ok.body.data.content;
        content.sections[3].blocks = [{ type: 'paragraph', text: '' }];
        const badContent = await patch().set('If-Match', v).send({ content });
        expect(badContent.status).toBe(400);
        expect(JSON.stringify(badContent.body.fieldErrors)).toMatch(
          /content\.sections\[3\]\.blocks\[0\]/,
        );

        const unknown = await patch()
          .set('If-Match', v)
          .send({
            content: { ...ok.body.data.content, sections: [{ id: 'x' }] },
          });
        expect(unknown.status).toBe(400);
        const empty = await patch().set('If-Match', v).send({});
        expect(empty.status).toBe(400);
      }));

    it.each(['name', 'primaryColor', 'accentColor', 'pricingStyle'])(
      'PATCH with %s: null is a 400 and changes nothing',
      (field) =>
        run(['ADMIN'], async (ctx) => {
          const tpl = await newTemplate(ctx);
          const res = await ctx
            .as('ADMIN', 'patch', `/quotation-templates/${tpl.id}`)
            .set('If-Match', tpl.updatedAt)
            .send({ [field]: null });
          expect(res.status).toBe(400);
          expect(res.body.success).toBe(false);
          const after = await ctx.as(
            'ADMIN',
            'get',
            `/quotation-templates/${tpl.id}`,
          );
          expect(after.body.data.updatedAt).toBe(tpl.updatedAt);
          expect(after.body.data[field]).toEqual(tpl[field]);
        }),
    );

    it('PUT /quotations/:id/template: 428, 412 and a missing templateId', () =>
      run(['ADMIN', 'S1'], async (ctx) => {
        const { withToken, s1 } = ctx;
        const tpl = await newTemplate(ctx);
        const deal = await ctx.deal(s1.id, 'D');
        const q = (
          await withToken(
            s1.token,
            'post',
            `/deals/${deal.id}/quotations`,
          ).send({})
        ).body.data;
        const put = () =>
          withToken(s1.token, 'put', `/quotations/${q.id}/template`);
        expect((await put().send({ templateId: tpl.id })).status).toBe(428);
        const stale = await put()
          .set('If-Match', '2020-01-01T00:00:00.000Z')
          .send({ templateId: tpl.id });
        expect(stale.status).toBe(412);
        expect(stale.body.error).toBe(
          'This quotation was just changed. Reload and try again',
        );
        const missing = await put().set('If-Match', q.updatedAt).send({});
        expect(missing.status).toBe(400);
        expect(missing.body.fieldErrors).toHaveProperty('templateId');
        expect(
          (
            await put()
              .set('If-Match', q.updatedAt)
              .send({ templateId: 'nope' })
          ).status,
        ).toBe(400);
      }));

    it('the 51st active template is refused; archiving one makes room', () =>
      run(['ADMIN'], async (ctx) => {
        const { tx, company, as } = ctx;
        const first = await newTemplate(ctx); // standard pair + this one = 3 active
        const base = await tx.quotationTemplate.findUniqueOrThrow({
          where: { id: first.id },
        });
        for (let i = 0; i < 47; i += 1) {
          await tx.quotationTemplate.create({
            data: {
              companyId: company.id,
              name: `Bulk ${i}`,
              normalizedName: `bulk ${i}`,
              primaryColor: base.primaryColor,
              accentColor: base.accentColor,
              content: base.content as object,
            },
          });
        }
        expect((await templates(ctx)).length).toBe(50);
        const over = await as('ADMIN', 'post', '/quotation-templates').send({
          name: 'One too many',
        });
        expect(over.status).toBe(409);
        expect(over.body.error).toBe(
          'You can have up to 50 active templates. Archive one first',
        );
        expect(
          (
            await as(
              'ADMIN',
              'post',
              `/quotation-templates/${first.id}/archive`,
            ).send({})
          ).status,
        ).toBe(200);
        expect(
          (
            await as('ADMIN', 'post', '/quotation-templates').send({
              name: 'Fits now',
            })
          ).status,
        ).toBe(201);
      }));
  });

  // ---------------------------------------------------------------------------
  // Default, archive
  // ---------------------------------------------------------------------------

  describe('default and archive', () => {
    it('one default per company; make-default moves it; archiving the default is refused; archived templates cannot be edited or made default', () =>
      run(['ADMIN'], async (ctx) => {
        const { as, tx, company } = ctx;
        const mine = await newTemplate(ctx);
        let list = await templates(ctx);
        const std = list.find((t) => t.isDefault) as { id: string };
        expect(list.filter((t) => t.isDefault)).toHaveLength(1);

        const archiveDefault = await as(
          'ADMIN',
          'post',
          `/quotation-templates/${std.id}/archive`,
        ).send({});
        expect(archiveDefault.status).toBe(409);
        expect(archiveDefault.body.error).toBe(
          'Make another template the default first',
        );
        expect(
          (
            await tx.quotationTemplate.findUniqueOrThrow({
              where: { id: std.id },
            })
          ).archivedAt,
        ).toBeNull();

        const made = await as(
          'ADMIN',
          'post',
          `/quotation-templates/${mine.id}/make-default`,
        ).send({});
        expect(made.status).toBe(200);
        expect(made.body.data).toMatchObject({ isDefault: true });
        list = await templates(ctx);
        expect(list.filter((t) => t.isDefault).map((t) => t.id)).toEqual([
          mine.id,
        ]);
        expect(
          await tx.quotationTemplate.count({
            where: { companyId: company.id, isDefault: true },
          }),
        ).toBe(1);
        // Default first in the list.
        expect(list[0]?.id).toBe(mine.id);

        // The old default can now be archived, and then cannot be made default or edited.
        const archived = await as(
          'ADMIN',
          'post',
          `/quotation-templates/${std.id}/archive`,
        ).send({});
        expect(archived.status).toBe(200);
        expect(archived.body.data).toMatchObject({
          archived: true,
          isDefault: false,
        });
        const again = await as(
          'ADMIN',
          'post',
          `/quotation-templates/${std.id}/make-default`,
        ).send({});
        expect(again.status).toBe(409);
        expect(again.body.error).toBe('Unarchive the template first');
        const edit = await as(
          'ADMIN',
          'patch',
          `/quotation-templates/${std.id}`,
        )
          .set('If-Match', archived.body.data.updatedAt)
          .send({ name: 'Nope' });
        expect(edit.status).toBe(409);
        expect(edit.body.error).toBe('Unarchive the template first');
        expect((await templates(ctx, 'ARCHIVED')).map((t) => t.id)).toEqual([
          std.id,
        ]);
        // Archived templates are not offered and cannot be chosen.
        const options = await as(
          'ADMIN',
          'get',
          '/quotation-templates/options',
        );
        expect(
          options.body.data.map((o: { id: string }) => o.id),
        ).not.toContain(std.id);
        const deal = await ctx.deal(ctx.s1.id, 'D');
        const create = await as(
          'ADMIN',
          'post',
          `/deals/${deal.id}/quotations`,
        ).send({ templateId: std.id });
        expect(create.status).toBe(400);
        expect(create.body.fieldErrors.templateId).toEqual([
          'Choose an active template',
        ]);
        // Unarchive restores it, still not the default.
        const back = await as(
          'ADMIN',
          'post',
          `/quotation-templates/${std.id}/unarchive`,
        ).send({});
        expect(back.body.data).toMatchObject({
          archived: false,
          isDefault: false,
        });
      }));

    it('the database refuses a second default and an archived default', () =>
      run(['ADMIN'], async (ctx) => {
        const { tx, company } = ctx;
        const mine = await newTemplate(ctx);
        expect(
          await rejection(tx, () =>
            tx.$executeRawUnsafe(
              `UPDATE "QuotationTemplate" SET "isDefault" = true WHERE "id" = '${mine.id}'`,
            ),
          ),
        ).not.toBeNull();
        const def = await tx.quotationTemplate.findFirstOrThrow({
          where: { companyId: company.id, isDefault: true },
        });
        expect(
          await rejection(tx, () =>
            tx.$executeRawUnsafe(
              `UPDATE "QuotationTemplate" SET "archivedAt" = now() WHERE "id" = '${def.id}'`,
            ),
          ),
        ).not.toBeNull();
        // Names are unique per company, case and spacing aside.
        expect(
          await rejection(tx, () =>
            tx.quotationTemplate.create({
              data: {
                companyId: company.id,
                name: 'x',
                normalizedName: mine.name.toLowerCase(),
                primaryColor: '#1E9E4F',
                accentColor: '#0B3D5C',
                content: { sections: [] },
              },
            }),
          ),
        ).not.toBeNull();
      }));

    it('duplicate copies content under new section ids, is not default and is active; an archived source can be duplicated', () =>
      run(['ADMIN'], async (ctx) => {
        const { as } = ctx;
        const mine = await newTemplate(ctx);
        const copy = await as(
          'ADMIN',
          'post',
          `/quotation-templates/${mine.id}/duplicate`,
        ).send({
          name: 'Copy of mine',
        });
        expect(copy.status).toBe(201);
        expect(copy.body.data).toMatchObject({
          isDefault: false,
          archived: false,
          name: 'Copy of mine',
        });
        const ids = (x: any) =>
          x.content.sections.map((s: { id: string }) => s.id);
        expect(
          ids(copy.body.data).some((id: string) => ids(mine).includes(id)),
        ).toBe(false);
        const kinds = (x: any) =>
          x.content.sections.map((s: { kind: string }) => s.kind);
        expect(kinds(copy.body.data)).toEqual(kinds(mine));
        await as(
          'ADMIN',
          'post',
          `/quotation-templates/${mine.id}/archive`,
        ).send({});
        const fromArchived = await as(
          'ADMIN',
          'post',
          `/quotation-templates/${mine.id}/duplicate`,
        ).send({
          name: 'From archived',
        });
        expect(fromArchived.status).toBe(201);
        const clash = await as(
          'ADMIN',
          'post',
          `/quotation-templates/${mine.id}/duplicate`,
        ).send({
          name: 'copy of MINE',
        });
        expect(clash.status).toBe(409);
      }));
  });

  // ---------------------------------------------------------------------------
  // Snapshot and freeze
  // ---------------------------------------------------------------------------

  describe('the snapshot and the freeze', () => {
    async function withCover(ctx: Ctx) {
      const tpl = await newTemplate(ctx);
      const up = await upload(ctx, 'COVER', png(), 'cover.png');
      expect(up.status).toBe(201);
      const imageId = up.body.data.id as string;
      const withImage = await putCover(ctx, tpl, imageId);
      return { tpl: withImage, imageId };
    }

    async function draftFrom(ctx: Ctx, templateId: string) {
      const deal = await ctx.deal(ctx.s1.id, `D ${uid()}`);
      const res = await ctx
        .withToken(ctx.s1.token, 'post', `/deals/${deal.id}/quotations`)
        .send({ templateId });
      expect(res.status).toBe(201);
      return res.body.data;
    }

    it('create copies the template: content, template id, prefix, images; later edits and archiving leave the draft alone', () =>
      run(['ADMIN', 'S1'], async (ctx) => {
        const { tx, as } = ctx;
        const { tpl, imageId } = await withCover(ctx);
        const prefixed = await as(
          'ADMIN',
          'patch',
          `/quotation-templates/${tpl.id}`,
        )
          .set('If-Match', tpl.updatedAt)
          .send({ numberPrefix: 'zz', primaryColor: '#aa0000' });
        expect(prefixed.status).toBe(200);
        const q = await draftFrom(ctx, tpl.id);
        expect(q.number).toBe(`ZZ-${YEAR}-0001`);
        expect(q.document.template).toMatchObject({
          id: tpl.id,
          archived: false,
        });
        expect(q.document.serviceTitle).toBe(tpl.content.defaults.serviceTitle);
        expect(q.document.contractPeriod).toBe('12 months');

        const row = await tx.quotation.findUniqueOrThrow({
          where: { id: q.id },
          include: { images: true },
        });
        expect(row.templateId).toBe(tpl.id);
        expect(row.terms).toBeNull();
        const content = row.content as any;
        expect(content.template).toMatchObject({
          id: tpl.id,
          primaryColor: '#AA0000',
          numberPrefix: 'ZZ',
        });
        expect(content.sections.map((s: any) => s.kind)).toEqual(
          tpl.content.sections.map((s: any) => s.kind),
        );
        expect(content.frozen).toBeNull();
        expect(row.images.map((i) => [i.slot, i.brandImageId])).toEqual([
          ['COVER', imageId],
        ]);

        // Edit the template text, colours and cover; archive it. The draft keeps its copy.
        const before = JSON.stringify(content);
        const fresh = (
          await as('ADMIN', 'get', `/quotation-templates/${tpl.id}`)
        ).body.data;
        fresh.content.sections.find((s: any) => s.kind === 'SCOPE').blocks = [
          { type: 'paragraph', text: 'Rewritten after the quotation was made' },
        ];
        const edited = await as(
          'ADMIN',
          'patch',
          `/quotation-templates/${tpl.id}`,
        )
          .set('If-Match', fresh.updatedAt)
          .send({
            content: fresh.content,
            accentColor: '#00ff00',
            images: { cover: null },
          });
        expect(edited.status).toBe(200);
        // The default cannot be archived, so move the default first.
        const std = (await templates(ctx)).find((t) => t.isDefault) as {
          id: string;
        };
        expect(std.id).not.toBe(tpl.id);
        expect(
          (
            await as(
              'ADMIN',
              'post',
              `/quotation-templates/${tpl.id}/archive`,
            ).send({})
          ).status,
        ).toBe(200);

        const after = await tx.quotation.findUniqueOrThrow({
          where: { id: q.id },
          include: { images: true },
        });
        expect(JSON.stringify(after.content)).toBe(before);
        expect(after.images.map((i) => i.brandImageId)).toEqual([imageId]);
        const detail = await ctx.withToken(
          ctx.s1.token,
          'get',
          `/quotations/${q.id}`,
        );
        expect(detail.body.data.document.template).toMatchObject({
          id: tpl.id,
          archived: true,
        });
        expect(JSON.stringify(detail.body.data.document.scope)).not.toContain(
          'Rewritten',
        );
      }));

    it('a sent quotation freezes content, template and images; a template edit leaves its stored PDF and HTML alone', () =>
      run(['ADMIN', 'S1'], async (ctx) => {
        const {
          tx,
          as,
          storage,
          chromium,
          withToken,
          s1,
          contact,
          company,
          app: a,
        } = ctx;
        const { tpl, imageId } = await withCover(ctx);
        const q = await draftFrom(ctx, tpl.id);
        const sent = await withToken(
          s1.token,
          'post',
          `/quotations/${q.id}/send`,
        )
          .set('If-Match', q.updatedAt)
          .send({ contactIds: [contact.id], subject: 'S', message: 'M' });
        expect(sent.status).toBe(200);
        expect((a as TestApp).fakeMail.sent).toHaveLength(1);

        const row = await tx.quotation.findUniqueOrThrow({
          where: { id: q.id },
          include: { images: true },
        });
        expect(row.status).toBe('SENT');
        expect(row.pdfStorageKey).toMatch(
          new RegExp(`^documents/${company.id}/quotation/${q.id}/.+\\.pdf$`),
        );
        expect(row.htmlStorageKey).toMatch(
          new RegExp(`^documents/${company.id}/quotation/${q.id}/.+\\.html$`),
        );
        const frozen = (row.content as any).frozen;
        expect(frozen).toMatchObject({
          client: { name: 'Client LLC' },
          issuedOn: TODAY,
        });
        const html = (
          storage.files.get(row.htmlStorageKey as string) as Buffer
        ).toString('utf8');
        // The stored HTML names images by token, never by data URI, and has no script.
        expect(html).toContain(`asset:brand-image/${imageId}`);
        expect(html).not.toContain('data:image');
        expect(html).not.toMatch(/<script/i);
        const pdf = storage.files.get(row.pdfStorageKey as string) as Buffer;
        expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
        // The PDF was printed from the HTML with the tokens inlined.
        expect(chromium.lastHtml()).toContain('data:image/png;base64');
        const storedBefore = [...storage.files.entries()].map(([k, v]) => [
          k,
          v.toString('base64'),
        ]);
        const contentBefore = JSON.stringify(row.content);

        // The service refuses.
        const patch = await withToken(s1.token, 'patch', `/quotations/${q.id}`)
          .set('If-Match', sent.body.data.updatedAt)
          .send({ serviceTitle: 'Changed' });
        expect(patch.status).toBe(409);
        expect(patch.body.error).toBe(
          "Sent quotations can't be changed. Revise it instead",
        );
        const other = await newTemplate(ctx);
        const apply = await withToken(
          s1.token,
          'put',
          `/quotations/${q.id}/template`,
        )
          .set('If-Match', sent.body.data.updatedAt)
          .send({ templateId: other.id });
        expect(apply.status).toBe(409);
        expect(apply.body.error).toBe(
          "Sent quotations can't be changed. Revise it instead",
        );

        // The database refuses, bypassing the service.
        const fail = async (sql: string) =>
          expect(
            await rejection(tx, () => tx.$executeRawUnsafe(sql)),
          ).not.toBeNull();
        await fail(
          `UPDATE "Quotation" SET "content" = '{"schema":1}'::jsonb WHERE "id" = '${q.id}'`,
        );
        await fail(
          `UPDATE "Quotation" SET "templateId" = '${other.id}' WHERE "id" = '${q.id}'`,
        );
        await fail(
          `UPDATE "Quotation" SET "templateId" = NULL WHERE "id" = '${q.id}'`,
        );
        await fail(
          `UPDATE "Quotation" SET "htmlStorageKey" = 'documents/x/other.html' WHERE "id" = '${q.id}'`,
        );
        await fail(
          `UPDATE "Quotation" SET "htmlStorageKey" = NULL WHERE "id" = '${q.id}'`,
        );
        await fail(
          `UPDATE "Quotation" SET "pdfStorageKey" = 'documents/x/other.pdf' WHERE "id" = '${q.id}'`,
        );
        await fail(
          `DELETE FROM "QuotationImage" WHERE "quotationId" = '${q.id}'`,
        );
        await fail(
          `UPDATE "QuotationImage" SET "slot" = 'QR_CODE' WHERE "quotationId" = '${q.id}'`,
        );
        const logo = await upload(ctx, 'QR_CODE', png(), 'qr.png');
        await fail(
          `INSERT INTO "QuotationImage" ("quotationId", "slot", "brandImageId", "companyId") VALUES ('${q.id}', 'QR_CODE', '${logo.body.data.id}', '${company.id}')`,
        );
        await fail(`DELETE FROM "Quotation" WHERE "id" = '${q.id}'`);

        // Editing and archiving the template leaves every stored byte of the sent version alone.
        const fresh = (
          await as('ADMIN', 'get', `/quotation-templates/${tpl.id}`)
        ).body.data;
        fresh.content.sections.find((s: any) => s.kind === 'SCOPE').blocks = [
          { type: 'paragraph', text: 'Changed later' },
        ];
        expect(
          (
            await as('ADMIN', 'patch', `/quotation-templates/${tpl.id}`)
              .set('If-Match', fresh.updatedAt)
              .send({
                content: fresh.content,
                name: 'Renamed later',
                images: { cover: null },
              })
          ).status,
        ).toBe(200);
        expect(
          (
            await as(
              'ADMIN',
              'post',
              `/quotation-templates/${tpl.id}/archive`,
            ).send({})
          ).status,
        ).toBe(200);
        const row2 = await tx.quotation.findUniqueOrThrow({
          where: { id: q.id },
          include: { images: true },
        });
        expect(JSON.stringify(row2.content)).toBe(contentBefore);
        expect(row2.templateId).toBe(tpl.id);
        expect(row2.images.map((i) => i.brandImageId)).toEqual([imageId]);
        expect(
          [...storage.files.entries()].map(([k, v]) => [
            k,
            v.toString('base64'),
          ]),
        ).toEqual(expect.arrayContaining(storedBefore));
        // The download returns the stored bytes, not a new render.
        const rendersBefore = chromium.documentRenders().length;
        const dl = await withToken(s1.token, 'get', `/quotations/${q.id}/pdf`)
          .buffer(true)
          .parse(binary);
        expect(dl.status).toBe(200);
        expect(dl.body).toEqual(pdf);
        expect(chromium.documentRenders().length).toBe(rendersBefore);

        // The cover image is still used by the sent quotation: it cannot be deleted.
        const del = await as(
          'ADMIN',
          'delete',
          `/brand-images/${imageId}`,
        ).send({});
        expect(del.status).toBe(409);
        expect(del.body.error).toBe('This image is used by 1 quotation');
        expect(
          storage.files.has(
            (await tx.brandImage.findUniqueOrThrow({ where: { id: imageId } }))
              .storageKey,
          ),
        ).toBe(true);
      }));

    it('revise copies the content and images of the version revised; change template on a draft keeps the typed fields', () =>
      run(['ADMIN', 'S1'], async (ctx) => {
        const { tx, withToken, s1 } = ctx;
        const { tpl, imageId } = await withCover(ctx);
        const aml = (await templates(ctx)).find(
          (t) => t.name === 'AML Compliance',
        ) as { id: string };
        const q = await draftFrom(ctx, tpl.id);
        const edited = await withToken(s1.token, 'patch', `/quotations/${q.id}`)
          .set('If-Match', q.updatedAt)
          .send({
            serviceTitle: 'My service',
            contractPeriod: null,
            scope: [{ type: 'paragraph', text: 'Typed scope' }],
          });
        expect(edited.status).toBe(200);
        expect(edited.body.data.document).toMatchObject({
          serviceTitle: 'My service',
          contractPeriod: null,
          scope: [{ type: 'paragraph', text: 'Typed scope' }],
        });
        // An intro was switched off in the standard template: refused with the plan's words.
        const noIntro = await withToken(
          s1.token,
          'patch',
          `/quotations/${q.id}`,
        )
          .set('If-Match', edited.body.data.updatedAt)
          .send({ intro: [{ type: 'paragraph', text: 'Hello' }] });
        expect(noIntro.status).toBe(400);
        expect(noIntro.body.fieldErrors.intro).toEqual([
          "This quotation's template has no Introduction section",
        ]);

        const switched = await withToken(
          s1.token,
          'put',
          `/quotations/${q.id}/template`,
        )
          .set('If-Match', edited.body.data.updatedAt)
          .send({ templateId: aml.id });
        expect(switched.status).toBe(200);
        expect(switched.body.data.document.template.id).toBe(aml.id);
        expect(switched.body.data.document.serviceTitle).toBe('My service');
        expect(JSON.stringify(switched.body.data.document.scope)).not.toContain(
          'Typed scope',
        );
        // The AML template has no images: the cover row is gone.
        expect(
          await tx.quotationImage.count({ where: { quotationId: q.id } }),
        ).toBe(0);

        // Back to the first template, then send and revise: v2 keeps v1's images and text.
        const back = await withToken(
          s1.token,
          'put',
          `/quotations/${q.id}/template`,
        )
          .set('If-Match', switched.body.data.updatedAt)
          .send({ templateId: tpl.id });
        expect(
          await tx.quotationImage.count({ where: { quotationId: q.id } }),
        ).toBe(1);
        const marked = await withToken(
          s1.token,
          'post',
          `/quotations/${q.id}/mark-sent`,
        )
          .set('If-Match', back.body.data.updatedAt)
          .send({});
        expect(marked.status).toBe(200);
        const rev = await withToken(
          s1.token,
          'post',
          `/quotations/${q.id}/revise`,
        ).send({});
        expect(rev.status).toBe(201);
        const v2 = await tx.quotation.findUniqueOrThrow({
          where: { id: rev.body.data.id },
          include: { images: true },
        });
        expect(v2.templateId).toBe(tpl.id);
        expect((v2.content as any).frozen).toBeNull();
        expect((v2.content as any).fields.serviceTitle).toBe('My service');
        expect(v2.images.map((i) => i.brandImageId)).toEqual([imageId]);
        expect(v2.number).toBe(q.number);
      }));

    it('a failed render on send leaves the draft untouched: no frozen block, no stored files, no clean-up rows', () =>
      run(['ADMIN', 'S1'], async (ctx) => {
        const { tx, withToken, s1, chromium, storage, contact, company } = ctx;
        const tpl = await newTemplate(ctx);
        const q = await draftFrom(ctx, tpl.id);
        const before = JSON.stringify(
          (await tx.quotation.findUniqueOrThrow({ where: { id: q.id } }))
            .content,
        );
        chromium.failPdf = new Error('boom');
        const res = await withToken(
          s1.token,
          'post',
          `/quotations/${q.id}/send`,
        )
          .set('If-Match', q.updatedAt)
          .send({ contactIds: [contact.id], subject: 'S', message: 'M' });
        expect(res.status).toBe(503);
        expect(res.body.error).toBe(
          'The PDF could not be made right now. Nothing was changed. Try again in a minute',
        );
        const row = await tx.quotation.findUniqueOrThrow({
          where: { id: q.id },
        });
        expect(row).toMatchObject({
          status: 'DRAFT',
          pdfStorageKey: null,
          htmlStorageKey: null,
          sendStartedAt: null,
        });
        expect(JSON.stringify(row.content)).toBe(before);
        expect(
          await tx.quotationImage.count({
            where: { quotationId: q.id, slot: 'LOGO' },
          }),
        ).toBe(0);
        expect(storage.files.size).toBe(0);
        expect(
          await tx.fileCleanup.count({
            where: { storageKey: { startsWith: `documents/${company.id}/` } },
          }),
        ).toBe(0);
        // The download fails the same way and writes nothing.
        chromium.failPdf = new Error('boom');
        const dl = await withToken(s1.token, 'get', `/quotations/${q.id}/pdf`);
        expect(dl.status).toBe(503);
        // And it works on the next try, from a fresh read (the failed send moved updatedAt).
        const fresh = await withToken(s1.token, 'get', `/quotations/${q.id}`);
        const ok = await withToken(s1.token, 'post', `/quotations/${q.id}/send`)
          .set('If-Match', fresh.body.data.updatedAt)
          .send({ contactIds: [contact.id], subject: 'S', message: 'M' });
        expect(ok.status).toBe(200);
      }));

    it('a PDF over 15 MB is refused with 422 and nothing is stored', () =>
      run(['ADMIN', 'S1'], async (ctx) => {
        const { tx, withToken, s1, chromium, storage, contact } = ctx;
        const q = await draftFrom(ctx, (await newTemplate(ctx)).id);
        chromium.pdfBytes = 15 * 1024 * 1024 + 1;
        const res = await withToken(
          s1.token,
          'post',
          `/quotations/${q.id}/send`,
        )
          .set('If-Match', q.updatedAt)
          .send({ contactIds: [contact.id], subject: 'S', message: 'M' });
        expect(res.status).toBe(422);
        expect(res.body.error).toBe(
          'The PDF is larger than 15 MB. Use smaller images in the template',
        );
        expect(
          (await tx.quotation.findUniqueOrThrow({ where: { id: q.id } }))
            .status,
        ).toBe('DRAFT');
        expect(storage.files.size).toBe(0);
      }));
  });

  // ---------------------------------------------------------------------------
  // Brand images
  // ---------------------------------------------------------------------------

  describe('brand images', () => {
    it('uploads each kind within its limits and lists them with usage; the content route streams with the right headers', () =>
      run(['ADMIN'], async (ctx) => {
        const { as, tx, company, storage } = ctx;
        for (const kind of [
          'COVER',
          'WATERMARK',
          'CLIENT_LOGOS',
          'FOOTER_STRIP',
          'QR_CODE',
        ]) {
          const res = await upload(ctx, kind, png(), `${kind}.png`);
          expect([kind, res.status]).toEqual([kind, 201]);
          expect(res.body.data).toMatchObject({
            kind,
            contentType: 'image/png',
            width: 2,
            height: 2,
            canDelete: true,
            usage: { templates: 0, quotations: 0 },
          });
          const row = await tx.brandImage.findUniqueOrThrow({
            where: { id: res.body.data.id },
          });
          expect(row.storageKey).toMatch(
            new RegExp(`^branding/${company.id}/images/[0-9a-f-]{36}\\.png$`),
          );
          expect(JSON.stringify(res.body)).not.toContain('branding/');
          expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
          expect(storage.files.has(row.storageKey)).toBe(true);
          expect(
            await tx.fileCleanup.count({
              where: { storageKey: row.storageKey },
            }),
          ).toBe(0);
        }
        const jp = await upload(ctx, 'COVER', jpeg(), 'photo.JPG');
        expect(jp.status).toBe(201);
        expect(jp.body.data.contentType).toBe('image/jpeg');
        const list = await as('ADMIN', 'get', '/brand-images?kind=COVER');
        expect(list.body.data.total).toBe(2);
        expect(
          list.body.data.items.every(
            (i: { kind: string }) => i.kind === 'COVER',
          ),
        ).toBe(true);
        expect(
          (await as('ADMIN', 'get', '/brand-images?kind=LOGO')).status,
        ).toBe(400);
        expect(
          (
            await as('ADMIN', 'post', '/brand-images?kind=LOGO').attach(
              'file',
              png(),
              { filename: 'a.png' },
            )
          ).status,
        ).toBe(400);
        expect(
          (
            await as('ADMIN', 'post', '/brand-images').attach('file', png(), {
              filename: 'a.png',
            })
          ).status,
        ).toBe(400);

        const content = await as(
          'ADMIN',
          'get',
          `/brand-images/${jp.body.data.id}/content`,
        )
          .buffer(true)
          .parse(binary);
        expect(content.status).toBe(200);
        expect(content.headers['content-type']).toContain('image/jpeg');
        expect(content.headers['cache-control']).toBe(
          'private, max-age=86400, immutable',
        );
        expect(content.headers['x-content-type-options']).toBe('nosniff');
        expect(content.headers['content-disposition']).toContain('inline');
        expect(content.body).toEqual(jpeg());
      }));

    it.each([
      ['COVER', 5 * 1024 * 1024, 'The cover photo must be 5 MB or smaller'],
      [
        'CLIENT_LOGOS',
        3 * 1024 * 1024,
        'The client logos image must be 3 MB or smaller',
      ],
      [
        'FOOTER_STRIP',
        2 * 1024 * 1024,
        'The footer brand strip must be 2 MB or smaller',
      ],
      ['WATERMARK', 1024 * 1024, 'The watermark must be 1 MB or smaller'],
      ['QR_CODE', 512 * 1024, 'The QR code must be 512 kB or smaller'],
    ])(
      '%s over %d bytes gets 413 "%s"; exactly at the limit is accepted',
      (kind, max, message) =>
        run(['ADMIN'], async (ctx) => {
          const over = await upload(ctx, kind, png(2, 2, max), 'big.png');
          expect(over.status).toBe(413);
          expect(over.body).toEqual({ success: false, error: message });
          const atLimit = await upload(
            ctx,
            kind,
            png(2, 2, max - png().length),
            'ok.png',
          );
          expect(atLimit.status).toBe(201);
          expect(ctx.storage.files.size).toBe(1);
        }),
    );

    it.each([
      ['COVER', 6000],
      ['CLIENT_LOGOS', 5000],
      ['FOOTER_STRIP', 6000],
      ['WATERMARK', 3000],
      ['QR_CODE', 2000],
    ])('%s: %d px is accepted, one more is refused on file', (kind, max) =>
      run(['ADMIN'], async (ctx) => {
        const ok = await upload(ctx, kind, png(max, 1), 'wide.png');
        expect(ok.status).toBe(201);
        expect(ok.body.data.width).toBe(max);
        for (const bad of [png(max + 1, 1), png(1, max + 1)]) {
          const res = await upload(ctx, kind, bad, 'wide.png');
          expect(res.status).toBe(400);
          expect(res.body.fieldErrors.file[0]).toBe(
            `This image can't be used. Save it as a standard PNG or JPEG, at most ${max} pixels wide`,
          );
        }
        expect(ctx.storage.files.size).toBe(1);
      }),
    );

    it('refuses wrong types, a missing file, a decode failure and an extra field, storing nothing', () =>
      run(['ADMIN'], async (ctx) => {
        const { as, storage, tx, company, chromium } = ctx;
        const none = await as('ADMIN', 'post', '/brand-images?kind=COVER');
        expect(none.status).toBe(400);
        expect(none.body.fieldErrors.file).toEqual(['Choose an image']);
        const empty = await upload(ctx, 'COVER', Buffer.alloc(0), 'a.png');
        expect(empty.status).toBe(400);
        const cases: [string, Buffer, string][] = [
          ['text named .png', Buffer.from('hello'), 'a.png'],
          [
            'svg',
            Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
            'a.svg',
          ],
          [
            'webp',
            Buffer.concat([
              Buffer.from('RIFF'),
              Buffer.from([0x24, 0, 0, 0]),
              Buffer.from('WEBPVP8 '),
              Buffer.alloc(40),
            ]),
            'a.webp',
          ],
          ['pdf named .jpg', Buffer.from('%PDF-1.7\n%test\n'), 'a.jpg'],
          ['jpeg bytes named .png', jpeg(), 'a.png'],
          ['png bytes named .jpg', png(), 'a.jpg'],
        ];
        for (const [name, bytes, filename] of cases) {
          const res = await upload(ctx, 'COVER', bytes, filename);
          expect([name, res.status, res.body.fieldErrors?.file]).toEqual([
            name,
            400,
            ['Use a PNG or JPEG image'],
          ]);
        }
        chromium.imageWidth = 0;
        const undecodable = await upload(ctx, 'COVER', png(), 'a.png');
        expect(undecodable.status).toBe(400);
        expect(undecodable.body.fieldErrors.file[0]).toContain(
          "This image can't be used",
        );
        chromium.imageWidth = 10;
        const extra = await as('ADMIN', 'post', '/brand-images?kind=COVER')
          .field('note', 'x')
          .attach('file', png(), { filename: 'a.png' });
        expect(extra.status).toBeGreaterThanOrEqual(400);
        expect(storage.files.size).toBe(0);
        expect(
          await tx.brandImage.count({ where: { companyId: company.id } }),
        ).toBe(0);
        // The browser's content type is never trusted.
        const lying = await as(
          'ADMIN',
          'post',
          '/brand-images?kind=COVER',
        ).attach('file', png(), {
          filename: 'a.png',
          contentType: 'text/plain',
        });
        expect(lying.status).toBe(201);
      }));

    it('delete is refused while a template uses the image, allowed when unused, and removes the content', () =>
      run(['ADMIN'], async (ctx) => {
        const { as, tx, storage } = ctx;
        const tpl = await newTemplate(ctx);
        const img = (await upload(ctx, 'COVER', png(), 'cover.png')).body.data;
        const unused = (await upload(ctx, 'WATERMARK', png(), 'w.png')).body
          .data;
        const withImage = await putCover(ctx, tpl, img.id);
        expect(withImage.images.cover).toMatchObject({
          id: img.id,
          kind: 'COVER',
        });
        const listed = await as('ADMIN', 'get', '/brand-images?kind=COVER');
        expect(listed.body.data.items[0]).toMatchObject({
          id: img.id,
          canDelete: false,
          usage: { templates: 1, quotations: 0 },
        });
        const refused = await as(
          'ADMIN',
          'delete',
          `/brand-images/${img.id}`,
        ).send({});
        expect(refused.status).toBe(409);
        expect(refused.body.error).toBe('This image is used by 1 template');
        expect(await tx.brandImage.count({ where: { id: img.id } })).toBe(1);

        const key = (
          await tx.brandImage.findUniqueOrThrow({ where: { id: unused.id } })
        ).storageKey;
        const gone = await as(
          'ADMIN',
          'delete',
          `/brand-images/${unused.id}`,
        ).send({});
        expect(gone.status).toBe(200);
        expect(gone.body.data).toEqual({ id: unused.id });
        expect(await tx.brandImage.count({ where: { id: unused.id } })).toBe(0);
        // Removed right after the commit; the job is only the safety net.
        expect(storage.files.has(key)).toBe(false);
        expect(await tx.fileCleanup.count({ where: { storageKey: key } })).toBe(
          0,
        );

        // Clearing the slot frees the first image.
        await putCover(ctx, withImage, null);
        expect(
          (await as('ADMIN', 'delete', `/brand-images/${img.id}`).send({}))
            .status,
        ).toBe(200);
      }));

    it('a template slot takes only an image of the right kind', () =>
      run(['ADMIN'], async (ctx) => {
        const { as } = ctx;
        const tpl = await newTemplate(ctx);
        const wm = (await upload(ctx, 'WATERMARK', png(), 'w.png')).body.data;
        const res = await as('ADMIN', 'patch', `/quotation-templates/${tpl.id}`)
          .set('If-Match', tpl.updatedAt)
          .send({ images: { cover: wm.id } });
        expect(res.status).toBe(400);
        expect(res.body.fieldErrors['images.cover']).toEqual([
          'Choose a cover photo from the library',
        ]);
        const missing = await as(
          'ADMIN',
          'patch',
          `/quotation-templates/${tpl.id}`,
        )
          .set('If-Match', tpl.updatedAt)
          .send({ images: { cover: NOBODY } });
        expect(missing.status).toBe(400);
      }));

    it('the logo is never listed or streamed through the library routes', () =>
      run(['ADMIN', 'SUPER_ADMIN'], async (ctx) => {
        const { as } = ctx;
        const up = await as(
          'SUPER_ADMIN',
          'put',
          '/settings/company/logo',
        ).attach('file', png(), {
          filename: 'logo.png',
        });
        expect(up.status).toBe(200);
        const logo = await ctx.tx.brandImage.findFirstOrThrow({
          where: { companyId: ctx.company.id, kind: 'LOGO' },
        });
        expect(
          (await as('ADMIN', 'get', '/brand-images')).body.data.total,
        ).toBe(0);
        expect(
          (await as('ADMIN', 'get', `/brand-images/${logo.id}/content`)).status,
        ).toBe(404);
        expect(
          (await as('ADMIN', 'delete', `/brand-images/${logo.id}`).send({}))
            .status,
        ).toBe(404);
      }));
  });

  // ---------------------------------------------------------------------------
  // The number pattern
  // ---------------------------------------------------------------------------

  describe('the number pattern', () => {
    const settings = (
      ctx: Ctx,
      over: Record<string, unknown>,
      updatedAt?: string | null,
    ) =>
      ctx.as('SUPER_ADMIN', 'put', '/settings/quotations').send({
        prefix: 'VAT',
        numberPattern: '{PREFIX}/{YYYY}/{MM}/{SEQ}',
        sequenceDigits: 1,
        resetEvery: 'YEAR',
        validityDays: 30,
        emailSubject: 'Quotation {number}',
        emailMessage: 'Hello {name}',
        updatedAt,
        ...over,
      });

    async function create(ctx: Ctx, title = `D${uid()}`) {
      const deal = await ctx.deal(ctx.s1.id, title);
      const res = await ctx
        .withToken(ctx.s1.token, 'post', `/deals/${deal.id}/quotations`)
        .send({});
      expect(res.status).toBe(201);
      return res.body.data;
    }

    it('VAT/<year>/<month>/204 after setting the next number to 204, then 205; the file name replaces "/"', () =>
      run(['SUPER_ADMIN', 'S1'], async (ctx) => {
        const { as, tx, company } = ctx;
        const read = await as('SUPER_ADMIN', 'get', '/settings/quotations');
        const save = await settings(
          ctx,
          { nextSequence: 204 },
          read.body.data.updatedAt,
        );
        expect(save.status).toBe(200);
        expect(save.body.data).toMatchObject({
          numberPattern: '{PREFIX}/{YYYY}/{MM}/{SEQ}',
          sequenceDigits: 1,
          resetEvery: 'YEAR',
          nextSequence: 204,
          nextNumber: `VAT/${YEAR}/${MONTH}/204`,
        });
        const a = await create(ctx);
        expect(a.number).toBe(`VAT/${YEAR}/${MONTH}/204`);
        const b = await create(ctx);
        expect(b.number).toBe(`VAT/${YEAR}/${MONTH}/205`);
        const seq = await tx.numberSequence.findFirstOrThrow({
          where: { companyId: company.id, type: 'QUOTATION' },
        });
        expect(seq).toMatchObject({ period: YEAR, nextValue: 206 });
        const pdf = await ctx
          .withToken(ctx.s1.token, 'get', `/quotations/${a.id}/pdf`)
          .buffer(true)
          .parse(binary);
        expect(pdf.headers['content-disposition']).toBe(
          `attachment; filename="VAT-${YEAR}-${MONTH}-204-v1.pdf"`,
        );
        // The number is on the cover and in the references of the HTML.
        expect(ctx.chromium.lastHtml()).toContain(`VAT/${YEAR}/${MONTH}/204`);

        // Lowering is refused with the plan's words; equal to the next value is accepted.
        const cur = await as('SUPER_ADMIN', 'get', '/settings/quotations');
        const lower = await settings(
          ctx,
          { nextSequence: 10 },
          cur.body.data.updatedAt,
        );
        expect(lower.status).toBe(400);
        expect(lower.body.fieldErrors.nextSequence).toEqual([
          'Numbers up to 205 are already used. Choose 206 or more',
        ]);
        const same = await settings(
          ctx,
          { nextSequence: 206 },
          cur.body.data.updatedAt,
        );
        expect(same.status).toBe(200);
        expect((await create(ctx)).number).toBe(`VAT/${YEAR}/${MONTH}/206`);
        // Raising is accepted and skips numbers.
        const cur2 = await as('SUPER_ADMIN', 'get', '/settings/quotations');
        expect(
          (await settings(ctx, { nextSequence: 300 }, cur2.body.data.updatedAt))
            .status,
        ).toBe(200);
        expect((await create(ctx)).number).toBe(`VAT/${YEAR}/${MONTH}/300`);
      }));

    it('the counter period follows the restart rule: YEAR keeps "<year>", MONTH uses "<year>-<month>", NEVER uses ""', () =>
      run(['SUPER_ADMIN', 'S1'], async (ctx) => {
        const { as, tx, company } = ctx;
        const periods = async () =>
          (
            await tx.numberSequence.findMany({
              where: { companyId: company.id, type: 'QUOTATION' },
            })
          )
            .map((r) => r.period)
            .sort();
        let stamp = (await as('SUPER_ADMIN', 'get', '/settings/quotations'))
          .body.data.updatedAt;
        const save = async (over: Record<string, unknown>) => {
          const res = await settings(ctx, over, stamp);
          expect(res.status).toBe(200);
          stamp = res.body.data.updatedAt;
        };
        await save({ resetEvery: 'YEAR' });
        expect((await create(ctx)).number).toBe(`VAT/${YEAR}/${MONTH}/1`);
        await save({ resetEvery: 'MONTH' });
        // A new counter for the month starts at 1; the number is already used, so it is skipped to 2.
        expect((await create(ctx)).number).toBe(`VAT/${YEAR}/${MONTH}/2`);
        await save({ resetEvery: 'NEVER', numberPattern: '{PREFIX}/{SEQ}' });
        expect((await create(ctx)).number).toBe('VAT/1');
        expect(await periods()).toEqual(['', YEAR, `${YEAR}-${MONTH}`].sort());
      }));

    it('refuses patterns that break the rules, with a message on numberPattern', () =>
      run(['SUPER_ADMIN'], async (ctx) => {
        const stamp = (
          await ctx.as('SUPER_ADMIN', 'get', '/settings/quotations')
        ).body.data.updatedAt;
        const cases: [string, Record<string, unknown>][] = [
          ['no {SEQ}', { numberPattern: '{PREFIX}/{YYYY}' }],
          ['two {SEQ}', { numberPattern: '{PREFIX}/{SEQ}/{SEQ}' }],
          [
            'MONTH without {MM}',
            { numberPattern: '{PREFIX}/{YYYY}/{SEQ}', resetEvery: 'MONTH' },
          ],
          [
            'YEAR without a year',
            { numberPattern: '{PREFIX}/{SEQ}', resetEvery: 'YEAR' },
          ],
          ['an illegal character', { numberPattern: '{PREFIX}_{YYYY}_{SEQ}' }],
          ['over 40 characters', { numberPattern: `${'A'.repeat(38)}{SEQ}` }],
          ['a leading slash', { numberPattern: '/{YYYY}/{SEQ}' }],
        ];
        for (const [name, over] of cases) {
          const res = await settings(ctx, over, stamp);
          expect([
            name,
            res.status,
            Object.keys(res.body.fieldErrors ?? {}),
          ]).toEqual([name, 400, expect.arrayContaining(['numberPattern'])]);
        }
        expect((await settings(ctx, { sequenceDigits: 7 }, stamp)).status).toBe(
          400,
        );
        expect((await settings(ctx, { nextSequence: 0 }, stamp)).status).toBe(
          400,
        );
        expect(
          (await settings(ctx, { nextSequence: 1_000_000 }, stamp)).status,
        ).toBe(400);
      }));

    it('a number already used is skipped, up to five tries, then 409', () =>
      run(['SUPER_ADMIN', 'S1'], async (ctx) => {
        const { as, tx, company, s1 } = ctx;
        const stamp = (await as('SUPER_ADMIN', 'get', '/settings/quotations'))
          .body.data.updatedAt;
        const save = await settings(
          ctx,
          { numberPattern: '{PREFIX}-{YYYY}-{SEQ}', sequenceDigits: 4 },
          stamp,
        );
        expect(save.status).toBe(200);
        // Hand-made quotations hold numbers 1 to 3.
        const d = await ctx.deal(s1.id, 'Taken');
        for (const n of [1, 2, 3]) {
          const deal = await ctx.deal(s1.id, `T${n}`);
          await tx.quotation.create({
            data: {
              companyId: company.id,
              dealId: deal.id,
              number: `VAT-${YEAR}-000${n}`,
              version: 1,
              currency: 'AED',
              billingInterval: 'MONTHLY',
              validUntil: new Date('2099-01-01T00:00:00.000Z'),
              vatRate: '5.00',
              subtotal: '0.00',
              discountTotal: '0.00',
              vatAmount: '0.00',
              total: '0.00',
              createdById: s1.id,
              content: { schema: 1 },
            },
          });
        }
        const res = await ctx
          .withToken(s1.token, 'post', `/deals/${d.id}/quotations`)
          .send({});
        expect(res.status).toBe(201);
        expect(res.body.data.number).toBe(`VAT-${YEAR}-0004`);
        // Five taken numbers in a row exhaust the tries.
        for (const n of [5, 6, 7, 8, 9]) {
          const deal = await ctx.deal(s1.id, `T${n}`);
          await tx.quotation.create({
            data: {
              companyId: company.id,
              dealId: deal.id,
              number: `VAT-${YEAR}-000${n}`,
              version: 1,
              currency: 'AED',
              billingInterval: 'MONTHLY',
              validUntil: new Date('2099-01-01T00:00:00.000Z'),
              vatRate: '5.00',
              subtotal: '0.00',
              discountTotal: '0.00',
              vatAmount: '0.00',
              total: '0.00',
              createdById: s1.id,
              content: { schema: 1 },
            },
          });
        }
        const d2 = await ctx.deal(s1.id, 'Next');
        const fail = await ctx
          .withToken(s1.token, 'post', `/deals/${d2.id}/quotations`)
          .send({});
        expect(fail.status).toBe(409);
        expect(fail.body.error).toBe(
          'The next quotation number is already used. Change the numbering in Settings > Quotations',
        );
        expect(await tx.quotation.count({ where: { dealId: d2.id } })).toBe(0);
      }));
  });

  // ---------------------------------------------------------------------------
  // The preview
  // ---------------------------------------------------------------------------

  describe('preview', () => {
    async function previewBody(ctx: Ctx, mutate?: (c: any) => void) {
      const tpl = await newTemplate(ctx);
      const content = tpl.content;
      mutate?.(content);
      return {
        templateId: tpl.id,
        numberPrefix: 'VAT',
        primaryColor: tpl.primaryColor,
        accentColor: tpl.accentColor,
        pricingStyle: tpl.pricingStyle,
        content,
        images: {},
      };
    }

    it('returns a PDF, not enveloped, with the plan headers; nothing is stored or created', () =>
      run(['ADMIN'], async (ctx) => {
        const { as, tx, company, storage, chromium } = ctx;
        const body = await previewBody(ctx);
        const quotationsBefore = await tx.quotation.count({
          where: { companyId: company.id },
        });
        const auditBefore = await tx.auditLog.count({
          where: { companyId: company.id },
        });
        const res = await as('ADMIN', 'post', '/quotation-templates/preview')
          .send(body)
          .buffer(true)
          .parse(binary);
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toContain('application/pdf');
        expect(res.headers['content-disposition']).toBe(
          'inline; filename="template-preview.pdf"',
        );
        expect(res.headers['cache-control']).toContain('no-store');
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
        const html = chromium.lastHtml();
        expect(html).toContain('PREVIEW');
        expect(html).toContain('Sample Trading LLC');
        expect(html).toContain(`VAT-${YEAR}-0001`);
        expect(storage.files.size).toBe(0);
        expect(
          await tx.quotation.count({ where: { companyId: company.id } }),
        ).toBe(quotationsBefore);
        expect(
          await tx.auditLog.count({ where: { companyId: company.id } }),
        ).toBe(auditBefore);
        // The counter is not advanced by a preview.
        expect(
          await tx.numberSequence.count({
            where: { companyId: company.id, type: 'QUOTATION' },
          }),
        ).toBe(0);
      }));

    it('hostile text in the template comes out inert in the printed HTML', () =>
      run(['ADMIN'], async (ctx) => {
        const { as, chromium } = ctx;
        const evil =
          '<script>alert(1)</script> <img src=x onerror=alert(1)> javascript:alert(1) https://evil.example/x.png';
        const body = await previewBody(ctx, (c) => {
          const scope = c.sections.find((s: any) => s.kind === 'SCOPE');
          scope.title = evil;
          scope.blocks = [
            { type: 'paragraph', text: evil },
            { type: 'bullets', items: [evil] },
            {
              type: 'table',
              columns: ['<script>alert(1)</script>'],
              rows: [[evil]],
              numbered: false,
            },
          ];
          c.cover.submittedToLabel = '<b>x</b>';
          c.defaults.serviceTitle = evil;
        });
        const res = await as('ADMIN', 'post', '/quotation-templates/preview')
          .send(body)
          .buffer(true)
          .parse(binary);
        expect(res.status).toBe(200);
        const html = chromium.lastHtml();
        expect(html).not.toMatch(/<script/i);
        expect(html).not.toMatch(/<[a-z][^>]*\son[a-z]+\s*=/i);
        expect(html).not.toMatch(/<a\s/i);
        expect(html).not.toMatch(
          /(src|href)\s*=\s*["']?(https?:|javascript:)/i,
        );
        expect(html).not.toMatch(/url\(\s*["']?https?:/i);
        expect(html).toContain('&lt;script&gt;');
        expect(html).toContain('Content-Security-Policy');
      }));

    it('validates the posted values and answers 503 when the renderer fails, leaving nothing behind', () =>
      run(['ADMIN'], async (ctx) => {
        const { as, chromium, storage } = ctx;
        const body = await previewBody(ctx);
        const bad = await as(
          'ADMIN',
          'post',
          '/quotation-templates/preview',
        ).send({
          ...body,
          primaryColor: 'red',
          content: { schema: 1, sections: [] },
        });
        expect(bad.status).toBe(400);
        expect(Object.keys(bad.body.fieldErrors)).toEqual(
          expect.arrayContaining(['primaryColor']),
        );
        const missing = await as(
          'ADMIN',
          'post',
          '/quotation-templates/preview',
        ).send({});
        expect(missing.status).toBe(400);
        chromium.failPdf = new Error('boom');
        const down = await as(
          'ADMIN',
          'post',
          '/quotation-templates/preview',
        ).send(body);
        expect(down.status).toBe(503);
        expect(down.body.error).toBe(
          'The PDF could not be made right now. Nothing was changed. Try again in a minute',
        );
        expect(storage.files.size).toBe(0);
      }));
  });
});
