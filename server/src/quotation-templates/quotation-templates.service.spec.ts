/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { HttpException, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../common/types/auth-user';
import { parseTemplateContent } from '../document-html/content';
import { QuotationTemplatesService } from './quotation-templates.service';
import { withFreshIds } from './quotation-snapshot';
import { STANDARD_TEMPLATES } from './standard-templates';

beforeAll(() => Logger.overrideLogger(false));
afterAll(() => Logger.overrideLogger(['log', 'warn', 'error']));

const COMPANY = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const USER = {
  id: 'user-1',
  companyId: COMPANY,
  company: { id: COMPANY, name: 'Vista', timezone: 'Asia/Dubai' },
} as unknown as AuthUser;

type Row = {
  id: string;
  companyId: string;
  name: string;
  normalizedName: string;
  description: string | null;
  isDefault: boolean;
  archivedAt: Date | null;
  numberPrefix: string | null;
  primaryColor: string;
  accentColor: string;
  pricingStyle: 'SIMPLE' | 'DETAILED';
  content: unknown;
  coverImageId: string | null;
  watermarkImageId: string | null;
  clientLogosImageId: string | null;
  footerStripImageId: string | null;
  qrCodeImageId: string | null;
  createdAt: Date;
  updatedAt: Date;
  _count: { quotations: number };
};

function standard(): any {
  const [first] = STANDARD_TEMPLATES;
  if (first === undefined) throw new Error('no standard template');
  return withFreshIds(first.content);
}

function row(extra: Partial<Row> = {}): Row {
  return {
    id: randomUUID(),
    companyId: COMPANY,
    name: 'Classic',
    normalizedName: 'classic',
    description: null,
    isDefault: false,
    archivedAt: null,
    numberPrefix: null,
    primaryColor: '#1E9E4F',
    accentColor: '#0B3C5D',
    pricingStyle: 'SIMPLE',
    content: standard(),
    coverImageId: null,
    watermarkImageId: null,
    clientLogosImageId: null,
    footerStripImageId: null,
    qrCodeImageId: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-10T10:00:00.000Z'),
    _count: { quotations: 0 },
    ...extra,
  };
}

function build(
  rows: Row[] = [row({ isDefault: true })],
  opts: { p2002?: string } = {},
) {
  const store = new Map<string, Row>(rows.map((r) => [r.id, r]));
  const log: string[] = [];
  const matches = (r: Row, where: any): boolean => {
    if (where.companyId !== undefined && where.companyId !== r.companyId) {
      return false;
    }
    if (where.id !== undefined && where.id !== r.id) return false;
    if (where.isDefault !== undefined && where.isDefault !== r.isDefault) {
      return false;
    }
    if (where.archivedAt === null && r.archivedAt !== null) return false;
    if (where.archivedAt?.not === null && r.archivedAt === null) return false;
    if (
      where.OR !== undefined &&
      !where.OR.some((alt: any) => matches(r, alt))
    ) {
      return false;
    }
    return true;
  };
  const quotationTemplate = {
    count: jest.fn((args: any) =>
      Promise.resolve(
        [...store.values()].filter((r) => matches(r, args.where)).length,
      ),
    ),
    findMany: jest.fn((args: any) =>
      Promise.resolve(
        [...store.values()]
          .filter((r) => matches(r, args.where))
          .sort(
            (a, b) =>
              Number(b.isDefault) - Number(a.isDefault) ||
              a.name.localeCompare(b.name),
          ),
      ),
    ),
    findFirst: jest.fn((args: any) =>
      Promise.resolve(
        (() => {
          const found = [...store.values()].find((r) => matches(r, args.where));
          return found ? { ...found } : null;
        })(),
      ),
    ),
    create: jest.fn((args: any) => {
      if (opts.p2002) {
        return Promise.reject(
          Object.assign(
            new Error(
              'Unique constraint failed on the fields: (`companyId`,`normalizedName`)',
            ),
            { code: 'P2002', meta: { target: [opts.p2002] } },
          ),
        );
      }
      const created = row({ ...args.data, id: randomUUID() });
      store.set(created.id, created);
      log.push(`create:${created.name}`);
      return Promise.resolve({ id: created.id });
    }),
    update: jest.fn((args: any) => {
      const r = store.get(args.where.id);
      if (!r) throw new Error('no row');
      Object.assign(r, args.data);
      r.updatedAt = new Date(r.updatedAt.getTime() + 1000);
      log.push(`update:${r.name}:${JSON.stringify(Object.keys(args.data))}`);
      return Promise.resolve({ id: r.id });
    }),
  };
  const tx: any = {
    quotationTemplate,
    brandImage: {},
    $executeRaw: jest.fn(() => Promise.resolve(1)),
    $queryRaw: jest.fn(() => {
      log.push('lock');
      return Promise.resolve([]);
    }),
  };
  const prisma: any = {
    ...tx,
    $transaction: jest.fn((fn: (t: unknown) => Promise<unknown>) => fn(tx)),
    numberSequence: {
      findUnique: jest.fn(() => Promise.resolve({ nextValue: 204 })),
    },
  };
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const branding = {
    lockSlots: jest.fn(() => Promise.resolve()),
    refs: jest.fn((_db: unknown, _company: string, ids: string[]) =>
      Promise.resolve(
        new Map(
          ids.map((id) => [
            id,
            {
              id,
              kind: 'COVER',
              name: 'cover.png',
              contentType: 'image/png',
              byteSize: 1,
              width: 1,
              height: 1,
              createdAt: '2026-12-01T00:00:00.000Z',
            },
          ]),
        ),
      ),
    ),
    assetsFor: jest.fn(() => Promise.resolve(new Map())),
  };
  const catalog = {
    packageSnapshots: jest.fn(() =>
      Promise.resolve([
        {
          id: 'p1',
          name: 'Starter',
          tagline: null,
          lines: [],
          price: '1,200.00',
        },
      ]),
    ),
  };
  const settings = {
    companyProfile: jest.fn(() =>
      Promise.resolve({
        legalName: 'Vista LLC',
        addressLines: [],
        trn: null,
        phone: null,
        additionalPhones: [],
        email: null,
        website: null,
      }),
    ),
    quotationSettings: jest.fn(() =>
      Promise.resolve({
        prefix: 'QT',
        numberPattern: '{PREFIX}/{YYYY}/{MM}/{SEQ}',
        sequenceDigits: 1,
        resetEvery: 'YEAR',
        validityDays: 30,
        emailSubject: 's',
        emailMessage: 'm',
      }),
    ),
    currencies: jest.fn(() =>
      Promise.resolve({ default: 'AED', active: ['AED'] }),
    ),
    vatRate: jest.fn(() => Promise.resolve('5.00')),
    currentLogoImageId: jest.fn(() => Promise.resolve(null)),
  };
  const pdf = {
    renderSalesDocument: jest.fn((_view: any, _assets: any) =>
      Promise.resolve({ pdf: Buffer.from('%PDF-1.7 x'), html: '<p>x</p>' }),
    ),
  };
  const service = new QuotationTemplatesService(
    prisma,
    audit as any,
    branding as any,
    catalog as any,
    settings as any,
    pdf as any,
  );
  return {
    service,
    store,
    log,
    tx,
    prisma,
    audit,
    branding,
    catalog,
    settings,
    pdf,
    quotationTemplate,
  };
}

type H = ReturnType<typeof build>;

async function refusal(promise: Promise<unknown>): Promise<HttpException> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpException) return error;
    throw error;
  }
  throw new Error('expected a refusal');
}

const stamp = (r: Row): string => `"${r.updatedAt.toISOString()}"`;
const firstOf = (h: H): Row => [...h.store.values()][0];
const auditEntries = (h: H): any[] =>
  h.audit.record.mock.calls.flatMap((c: any[]) => c[2]);

describe('QuotationTemplatesService.list and options', () => {
  it('lists the active templates of the company only, default first', async () => {
    const h = build([
      row({ name: 'B' }),
      row({ name: 'A', isDefault: true }),
      row({ name: 'Old', archivedAt: new Date() }),
      row({ companyId: OTHER, name: 'Foreign' }),
    ]);
    const page = await h.service.list(USER, {
      page: 1,
      limit: 50,
      view: 'ACTIVE',
    } as any);
    expect(page.items.map((i) => i.name)).toEqual(['A', 'B']);
    expect(page.total).toBe(2);
    expect(h.quotationTemplate.findMany.mock.calls[0][0].where).toMatchObject({
      companyId: COMPANY,
      archivedAt: null,
    });
  });

  it('lists the archived ones on view=ARCHIVED', async () => {
    const h = build([
      row({ name: 'A', isDefault: true }),
      row({ name: 'Old', archivedAt: new Date() }),
    ]);
    const page = await h.service.list(USER, {
      page: 1,
      limit: 50,
      view: 'ARCHIVED',
    } as any);
    expect(page.items.map((i) => i.name)).toEqual(['Old']);
    expect(page.items[0]?.archived).toBe(true);
  });

  it('orders by the default flag then name when no sort is given, and by the sort otherwise', async () => {
    const h = build();
    await h.service.list(USER, { page: 1, limit: 50, view: 'ACTIVE' } as any);
    expect(
      h.quotationTemplate.findMany.mock.calls[0][0].orderBy.slice(0, 2),
    ).toEqual([{ isDefault: 'desc' }, { name: 'asc' }]);
    await h.service.list(USER, {
      page: 1,
      limit: 50,
      view: 'ACTIVE',
      sort: '-updatedAt',
    } as any);
    expect(h.quotationTemplate.findMany.mock.calls[1][0].orderBy[0]).toEqual({
      updatedAt: 'desc',
    });
  });

  it('shows the number of enabled sections and the quotation usage, never the content', async () => {
    const h = build([row({ isDefault: true, _count: { quotations: 3 } })]);
    const [item] = (
      await h.service.list(USER, { page: 1, limit: 50, view: 'ACTIVE' } as any)
    ).items;
    expect(item?.enabledSections).toBeGreaterThan(0);
    expect(item?.usage).toEqual({ quotations: 3 });
    expect(item).not.toHaveProperty('content');
  });

  it('gives the options: active only, default first, names and ids only', async () => {
    const h = build([
      row({ name: 'B' }),
      row({ name: 'A', isDefault: true }),
      row({ name: 'Old', archivedAt: new Date() }),
    ]);
    await h.service.options(USER);
    expect(h.quotationTemplate.findMany.mock.calls[0][0]).toMatchObject({
      where: { companyId: COMPANY, archivedAt: null },
      take: 50,
      select: { id: true, name: true, description: true, isDefault: true },
    });
  });
});

describe('QuotationTemplatesService.get', () => {
  it('returns the detail with content, images as refs and the actions', async () => {
    const h = build([row({ isDefault: true, coverImageId: 'img-1' })]);
    const detail = await h.service.get(USER, firstOf(h).id);
    expect(detail.content.schema).toBe(1);
    expect(detail.images.cover?.id).toBe('img-1');
    expect(detail.images.watermark).toBeNull();
    expect(detail.actions).toEqual({
      archive: false,
      unarchive: false,
      makeDefault: false,
    });
  });

  it('is 404 for a template of another company or a missing one', async () => {
    const h = build([row({ companyId: OTHER })]);
    const error = await refusal(h.service.get(USER, firstOf(h).id));
    expect(error.getStatus()).toBe(404);
    expect(error.message).toBe('Template not found');
  });

  it('gives 500 without detail when the stored content is damaged', async () => {
    const h = build([row({ isDefault: true, content: { schema: 9 } })]);
    const error = await refusal(h.service.get(USER, firstOf(h).id));
    expect(error.getStatus()).toBe(500);
    expect(error.message).toBe('Failed to load templates');
  });
});

describe('QuotationTemplatesService.create', () => {
  it('inserts the standard templates first when the company has none, then the new one', async () => {
    const h = build([]);
    const detail = await h.service.create(USER, { name: 'Mine' });
    const names = [...h.store.values()].map((r) => r.name);
    expect(names).toContain('Mine');
    expect(names.length).toBe(1 + STANDARD_TEMPLATES.length);
    expect([...h.store.values()].filter((r) => r.isDefault)).toHaveLength(1);
    expect(detail.isDefault).toBe(false);
    expect(detail.images).toEqual({
      cover: null,
      watermark: null,
      clientLogos: null,
      footerStrip: null,
      qrCode: null,
    });
  });

  it('copies the standard accounting content with fresh section ids and no images', async () => {
    const h = build();
    const detail = await h.service.create(USER, {
      name: 'Mine',
      description: 'D',
    });
    expect(parseTemplateContent(detail.content).ok).toBe(true);
    const ids = detail.content.sections.map((s) => s.id);
    const existing = (firstOf(h).content as any).sections.map((s: any) => s.id);
    expect(ids.some((id) => existing.includes(id))).toBe(false);
    expect(detail.description).toBe('D');
  });

  it('records the name, colours and section list in the audit row, with no text', async () => {
    const h = build();
    await h.service.create(USER, { name: 'Mine' });
    const [entry] = auditEntries(h);
    expect(entry.action).toBe('quotationtemplate.created');
    expect(entry.after).toMatchObject({
      name: 'Mine',
      duplicatedFromId: null,
      images: [],
    });
    expect(Array.isArray(entry.after.sections)).toBe(true);
    expect(JSON.stringify(entry)).not.toContain('Bookkeeping');
  });

  it('is 409 when the name is taken (P2002), without the database text', async () => {
    const h = build([row({ isDefault: true })], { p2002: 'normalizedName' });
    const error = await refusal(h.service.create(USER, { name: 'Classic' }));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe('A template with this name already exists');
  });

  it('is 409 at 50 active templates, and archived ones do not count', async () => {
    const full = Array.from({ length: 50 }, (_, i) =>
      row({ name: `T${i}`, isDefault: i === 0 }),
    );
    const h = build(full);
    const error = await refusal(h.service.create(USER, { name: 'Extra' }));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe(
      'You can have up to 50 active templates. Archive one first',
    );
    const withArchived = build([
      ...full.slice(0, 49),
      row({ name: 'Old', archivedAt: new Date() }),
    ]);
    await expect(
      withArchived.service.create(USER, { name: 'Extra' } as any),
    ).resolves.toBeDefined();
  });
});

describe('QuotationTemplatesService.duplicate', () => {
  it('copies content (new section ids), colours, prefix and images, and is not the default', async () => {
    const source = row({
      isDefault: true,
      numberPrefix: 'VAT',
      coverImageId: 'img-1',
      primaryColor: '#112233',
    });
    const h = build([source]);
    const detail = await h.service.duplicate(USER, source.id, {
      name: 'Copy',
    });
    expect(detail).toMatchObject({
      name: 'Copy',
      isDefault: false,
      numberPrefix: 'VAT',
      primaryColor: '#112233',
    });
    expect(detail.images.cover?.id).toBe('img-1');
    expect(detail.content.sections.map((s) => s.id)).not.toEqual(
      (source.content as any).sections.map((s: any) => s.id),
    );
    const [entry] = auditEntries(h);
    expect(entry.after.duplicatedFromId).toBe(source.id);
  });

  it('is 404 for a template of another company, and 409 at the limit', async () => {
    const foreign = row({ companyId: OTHER });
    const h = build([foreign]);
    expect(
      (
        await refusal(
          h.service.duplicate(USER, foreign.id, { name: 'C' } as any),
        )
      ).getStatus(),
    ).toBe(404);
    const full = Array.from({ length: 50 }, (_, i) =>
      row({ name: `T${i}`, isDefault: i === 0 }),
    );
    const f = build(full);
    expect(
      (
        await refusal(
          f.service.duplicate(USER, firstOf(f).id, { name: 'C' } as any),
        )
      ).getStatus(),
    ).toBe(409);
  });
});

describe('QuotationTemplatesService.update', () => {
  it('needs If-Match: 428 without it, 412 when it is stale', async () => {
    const h = build();
    const r = firstOf(h);
    const missing = await refusal(
      h.service.update(USER, r.id, { name: 'X' }, undefined),
    );
    expect(missing.getStatus()).toBe(428);
    expect(missing.message).toBe('Reload and try again');
    const stale = await refusal(
      h.service.update(USER, r.id, { name: 'X' }, '"2020-01-01T00:00:00.000Z"'),
    );
    expect(stale.getStatus()).toBe(412);
    expect(stale.message).toBe(
      'This template was just changed. Reload and try again',
    );
    expect(h.quotationTemplate.update).not.toHaveBeenCalled();
  });

  it('accepts the bare, quoted and weak forms of the stamp', async () => {
    for (const make of [
      (r: Row) => r.updatedAt.toISOString(),
      stamp,
      (r: Row) => `W/${stamp(r)}`,
    ]) {
      const h = build();
      const r = firstOf(h);
      await expect(
        h.service.update(USER, r.id, { description: 'D' } as any, make(r)),
      ).resolves.toBeDefined();
    }
  });

  it('refuses an empty change with 400', async () => {
    const h = build();
    const error = await refusal(
      h.service.update(USER, firstOf(h).id, {}, stamp(firstOf(h))),
    );
    expect(error.getStatus()).toBe(400);
  });

  it('locks the row, then writes the change, and a second save with the old stamp is refused', async () => {
    const h = build();
    const r = firstOf(h);
    const first = stamp(r);
    await h.service.update(
      USER,
      r.id,
      { name: 'New name', primaryColor: '#000000' },
      first,
    );
    expect(r.name).toBe('New name');
    expect(r.normalizedName).toBe('new name');
    expect(h.log[0]).toBe('lock');
    const again = await refusal(
      h.service.update(USER, r.id, { name: 'Other' }, first),
    );
    expect(again.getStatus()).toBe(412);
  });

  it('validates the content with the path of each problem, before any lock', async () => {
    const h = build();
    const r = firstOf(h);
    const content: any = JSON.parse(JSON.stringify(r.content));
    content.sections[2].blocks = [
      { type: 'paragraph', text: 'ok' },
      { type: 'bullets', items: ['a', 5] },
    ];
    const error = await refusal(
      h.service.update(USER, r.id, { content }, stamp(r)),
    );
    expect(error.getStatus()).toBe(400);
    expect(Object.keys((error.getResponse() as any).fieldErrors)).toEqual([
      'content.sections[2].blocks[1].items[1]',
    ]);
    expect(h.tx.$queryRaw).not.toHaveBeenCalled();
    expect(h.quotationTemplate.update).not.toHaveBeenCalled();
  });

  it('refuses to edit an archived template with "Unarchive the template first"', async () => {
    const h = build([row({ archivedAt: new Date() })]);
    const r = firstOf(h);
    const error = await refusal(
      h.service.update(USER, r.id, { name: 'X' }, stamp(r)),
    );
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe('Unarchive the template first');
  });

  it('checks the images through the library and keeps the slots it was not given', async () => {
    const h = build([row({ isDefault: true, coverImageId: 'keep-cover' })]);
    const r = firstOf(h);
    await h.service.update(
      USER,
      r.id,
      { images: { watermark: 'wm-1' } },
      stamp(r),
    );
    expect(h.branding.lockSlots).toHaveBeenCalledWith(
      expect.anything(),
      COMPANY,
      {
        watermark: 'wm-1',
      },
    );
    expect(r.watermarkImageId).toBe('wm-1');
    expect(r.coverImageId).toBe('keep-cover');
  });

  it('clears a slot with null', async () => {
    const h = build([row({ isDefault: true, coverImageId: 'c1' })]);
    const r = firstOf(h);
    await h.service.update(USER, r.id, { images: { cover: null } }, stamp(r));
    expect(r.coverImageId).toBeNull();
  });

  it('passes a wrong image kind through as the field error images.<slot>, and writes nothing', async () => {
    const h = build();
    const r = firstOf(h);
    h.branding.lockSlots.mockRejectedValueOnce(
      new HttpException(
        {
          message: 'Choose a cover photo from the library',
          fieldErrors: {
            'images.cover': ['Choose a cover photo from the library'],
          },
        },
        400,
      ),
    );
    const error = await refusal(
      h.service.update(
        USER,
        r.id,
        { images: { cover: randomUUID() } },
        stamp(r),
      ),
    );
    expect((error.getResponse() as any).fieldErrors).toHaveProperty([
      'images.cover',
    ]);
    expect(h.quotationTemplate.update).not.toHaveBeenCalled();
  });

  it('audits the changed fields, and for text only the section kinds that changed', async () => {
    const h = build();
    const r = firstOf(h);
    const content: any = JSON.parse(JSON.stringify(r.content));
    const scope = content.sections.find((s: any) => s.kind === 'SCOPE');
    scope.blocks = [{ type: 'paragraph', text: 'Very secret scope text' }];
    await h.service.update(USER, r.id, { content, name: 'Renamed' }, stamp(r));
    const [entry] = auditEntries(h);
    expect(entry.action).toBe('quotationtemplate.updated');
    expect(entry.after.name).toBe('Renamed');
    expect(entry.after.changedSections).toEqual(['SCOPE']);
    expect(JSON.stringify(entry)).not.toContain('Very secret');
  });

  it('writes no audit row when nothing changed', async () => {
    const h = build();
    const r = firstOf(h);
    await h.service.update(USER, r.id, { name: r.name }, stamp(r));
    expect(h.audit.record).not.toHaveBeenCalled();
  });

  it('is 404 for another company, and 409 on a taken name', async () => {
    const foreign = row({ companyId: OTHER });
    const h = build([foreign]);
    expect(
      (
        await refusal(
          h.service.update(
            USER,
            foreign.id,
            { name: 'X' } as any,
            stamp(foreign),
          ),
        )
      ).getStatus(),
    ).toBe(404);
    const taken = build();
    const r = firstOf(taken);
    taken.quotationTemplate.update.mockRejectedValueOnce(
      Object.assign(new Error('Unique constraint failed'), {
        code: 'P2002',
        meta: { target: ['normalizedName'] },
      }),
    );
    const error = await refusal(
      taken.service.update(USER, r.id, { name: 'Dup' }, stamp(r)),
    );
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe('A template with this name already exists');
  });
});

describe('QuotationTemplatesService.makeDefault, archive, unarchive', () => {
  it('moves the default flag: the old one is unset before the new one is set', async () => {
    const a = row({ name: 'A', isDefault: true });
    const b = row({ name: 'B' });
    const h = build([a, b]);
    const detail = await h.service.makeDefault(USER, b.id);
    expect(detail.isDefault).toBe(true);
    expect(a.isDefault).toBe(false);
    expect(b.isDefault).toBe(true);
    const updates = h.log.filter((l) => l.startsWith('update:'));
    expect(updates[0]).toContain('A');
    expect(updates[1]).toContain('B');
    expect(h.log[0]).toBe('lock');
    expect(auditEntries(h)[0]).toMatchObject({
      action: 'quotationtemplate.made_default',
      entityId: b.id,
      before: { previousDefaultId: a.id },
    });
  });

  it('does nothing and writes no audit row when it already is the default', async () => {
    const a = row({ isDefault: true });
    const h = build([a]);
    await h.service.makeDefault(USER, a.id);
    expect(h.quotationTemplate.update).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
  });

  it('refuses an archived template, and one of another company', async () => {
    const archived = row({ archivedAt: new Date() });
    const h = build([row({ isDefault: true }), archived]);
    const error = await refusal(h.service.makeDefault(USER, archived.id));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe('Unarchive the template first');
    const foreign = row({ companyId: OTHER });
    const f = build([foreign]);
    expect(
      (await refusal(f.service.makeDefault(USER, foreign.id))).getStatus(),
    ).toBe(404);
  });

  it('archives a template, with an audit row, and refuses the default', async () => {
    const a = row({ isDefault: true });
    const b = row({ name: 'B' });
    const h = build([a, b]);
    const detail = await h.service.archive(USER, b.id);
    expect(detail.archived).toBe(true);
    expect(b.archivedAt).toBeInstanceOf(Date);
    expect(auditEntries(h)[0].action).toBe('quotationtemplate.archived');
    const error = await refusal(h.service.archive(USER, a.id));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe('Make another template the default first');
  });

  it('archiving an archived template is a quiet no-op', async () => {
    const old = row({ archivedAt: new Date() });
    const h = build([row({ isDefault: true }), old]);
    await h.service.archive(USER, old.id);
    expect(h.audit.record).not.toHaveBeenCalled();
  });

  it('unarchives, and refuses when 50 active templates exist', async () => {
    const old = row({ name: 'Old', archivedAt: new Date() });
    const h = build([row({ isDefault: true }), old]);
    const detail = await h.service.unarchive(USER, old.id);
    expect(detail.archived).toBe(false);
    expect(auditEntries(h)[0].action).toBe('quotationtemplate.unarchived');
    const full = Array.from({ length: 50 }, (_, i) =>
      row({ name: `T${i}`, isDefault: i === 0 }),
    );
    const old2 = row({ name: 'Old2', archivedAt: new Date() });
    const f = build([...full, old2]);
    const error = await refusal(f.service.unarchive(USER, old2.id));
    expect(error.getStatus()).toBe(409);
  });
});

describe('QuotationTemplatesService.snapshotFor', () => {
  const facts = {
    billingInterval: 'MONTHLY' as const,
    currency: 'AED',
    keepFields: null,
  };

  it('takes the default template when none is named, and share-locks the row', async () => {
    const h = build([
      row({ isDefault: true, name: 'Def', numberPrefix: 'VAT' }),
    ]);
    const snapshot = await h.service.snapshotFor(h.tx, USER, null, facts);
    expect(snapshot.templateId).toBe(firstOf(h).id);
    expect(snapshot.numberPrefix).toBe('VAT');
    expect(snapshot.content.template.name).toBe('Def');
    expect(snapshot.content.frozen).toBeNull();
    expect(h.tx.$queryRaw).toHaveBeenCalled();
  });

  it('inserts the standard templates first for a company that has none', async () => {
    const h = build([]);
    const snapshot = await h.service.snapshotFor(h.tx, USER, null, facts);
    expect(h.store.size).toBe(STANDARD_TEMPLATES.length);
    expect(snapshot.content.template.name).toBe(
      STANDARD_TEMPLATES.find((t) => t.isDefault)?.name,
    );
  });

  it('locks the images of the template and returns them by slot', async () => {
    const h = build([
      row({ isDefault: true, coverImageId: 'c1', qrCodeImageId: 'q1' }),
    ]);
    const snapshot = await h.service.snapshotFor(h.tx, USER, null, facts);
    expect(snapshot.images).toEqual({
      cover: 'c1',
      watermark: null,
      clientLogos: null,
      footerStrip: null,
      qrCode: 'q1',
    });
    expect(h.branding.lockSlots).toHaveBeenCalledWith(
      h.tx,
      COMPANY,
      snapshot.images,
    );
  });

  it.each([
    ['an archived template', () => row({ archivedAt: new Date() })],
    ['a template of another company', () => row({ companyId: OTHER })],
  ])(
    'refuses %s with 400 "Choose an active template" on templateId',
    async (_name, make) => {
      const bad = make();
      const h = build([row({ isDefault: true }), bad]);
      const error = await refusal(
        h.service.snapshotFor(h.tx, USER, bad.id, facts),
      );
      expect(error.getStatus()).toBe(400);
      expect((error.getResponse() as any).fieldErrors).toEqual({
        templateId: ['Choose an active template'],
      });
    },
  );

  it('resolves the packages of a packages section for the interval and currency', async () => {
    const content: any = standard();
    const pkg = content.sections.find((s: any) => s.kind === 'PACKAGES');
    pkg.enabled = true;
    pkg.packageIds = [randomUUID()];
    const h = build([row({ isDefault: true, content })]);
    const snapshot = await h.service.snapshotFor(h.tx, USER, null, {
      ...facts,
      billingInterval: 'YEARLY',
      currency: 'USD',
    });
    const call = h.catalog.packageSnapshots.mock.calls[0] as any[];
    expect(call[1]).toBe(COMPANY);
    expect(call[2]).toEqual(pkg.packageIds);
    expect(call.slice(3)).toEqual(['YEARLY', 'USD']);
    expect(
      snapshot.content.sections.find((s) => s.kind === 'PACKAGES')
        ?.packages?.[0]?.name,
    ).toBe('Starter');
  });

  it('keeps the fields the quotation has', async () => {
    const h = build();
    const snapshot = await h.service.snapshotFor(h.tx, USER, null, {
      ...facts,
      keepFields: { serviceTitle: 'Mine', contractPeriod: null },
    });
    expect(snapshot.content.fields.serviceTitle).toBe('Mine');
  });
});

describe('QuotationTemplatesService.refreshPackages', () => {
  it('prices the packages again for the new interval and currency', async () => {
    const content: any = standard();
    const pkg = content.sections.find((s: any) => s.kind === 'PACKAGES');
    pkg.packageIds = [randomUUID()];
    const h = build();
    const result = await h.service.refreshPackages(
      h.tx,
      COMPANY,
      {
        schema: 1,
        template: {} as any,
        fields: {} as any,
        sections: content.sections,
        frozen: null,
      },
      'QUARTERLY',
      'USD',
    );
    expect(h.catalog.packageSnapshots.mock.calls[0].slice(3)).toEqual([
      'QUARTERLY',
      'USD',
    ]);
    expect(
      result.sections.find((s) => s.kind === 'PACKAGES')?.packages,
    ).toHaveLength(1);
  });
});

describe('QuotationTemplatesService.preview', () => {
  const dto = (extra: Record<string, unknown> = {}): any => ({
    primaryColor: '#1E9E4F',
    accentColor: '#0B3C5D',
    pricingStyle: 'DETAILED',
    content: standard(),
    images: { cover: 'c1' },
    ...extra,
  });

  it('renders a PDF from the posted values with sample data, a PREVIEW mark and the next number', async () => {
    const h = build();
    const pdf = await h.service.preview(USER, dto());
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const view = (h.pdf.renderSalesDocument.mock.calls[0] as any[])[0];
    expect(view.watermark).toBe('PREVIEW');
    expect(view.client.name).toBe('Sample Trading LLC');
    expect(view.theme.pricingStyle).toBe('DETAILED');
    expect(view.number).toMatch(/^QT\/\d{4}\/\d{2}\/204$/);
    expect(view.images.cover).toBe('c1');
    expect(view.lines).toHaveLength(2);
    expect(view.totals.total).toBe('2625.00');
  });

  it('uses the number prefix being edited, not the saved one', async () => {
    const h = build();
    await h.service.preview(USER, dto({ numberPrefix: 'VAT' }));
    expect(
      (h.pdf.renderSalesDocument.mock.calls[0] as any[])[0].number,
    ).toMatch(/^VAT\//);
  });

  it('stores nothing, audits nothing, takes no number and opens no transaction', async () => {
    const h = build();
    await h.service.preview(USER, dto());
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
    expect(h.quotationTemplate.create).not.toHaveBeenCalled();
    expect(h.quotationTemplate.update).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
    expect(h.tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('checks the images, and refuses a bad slot before rendering', async () => {
    const h = build();
    h.branding.lockSlots.mockRejectedValueOnce(
      new HttpException(
        {
          message: 'x',
          fieldErrors: {
            'images.cover': ['Choose a cover photo from the library'],
          },
        },
        400,
      ),
    );
    const error = await refusal(h.service.preview(USER, dto()));
    expect(error.getStatus()).toBe(400);
    expect(h.pdf.renderSalesDocument).not.toHaveBeenCalled();
  });

  it('refuses content that breaks the rules, with paths, before rendering', async () => {
    const h = build();
    const bad: any = standard();
    bad.sections[1].blocks = [{ type: 'script' }];
    const error = await refusal(h.service.preview(USER, dto({ content: bad })));
    expect(error.getStatus()).toBe(400);
    expect(h.pdf.renderSalesDocument).not.toHaveBeenCalled();
  });

  it('passes the renderer 503 through as it is', async () => {
    const h = build();
    h.pdf.renderSalesDocument.mockRejectedValueOnce(
      new HttpException('PDFs are busy right now. Try again in a minute', 503),
    );
    const error = await refusal(h.service.preview(USER, dto()));
    expect(error.getStatus()).toBe(503);
  });

  it('is scoped to the company in every read it makes', async () => {
    const h = build();
    await h.service.preview(USER, dto());
    expect(h.settings.companyProfile).toHaveBeenCalledWith(COMPANY);
    expect(h.branding.assetsFor).toHaveBeenCalledWith(
      COMPANY,
      expect.any(Array),
    );
  });
});
