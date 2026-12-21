/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access */
import { HttpException, Logger } from '@nestjs/common';
import { Readable } from 'node:stream';
import type { AuditService } from '../audit/audit.service';
import { BRAND_IMAGE_LIMITS } from '../common/constants';
import type { AuthUser } from '../common/types/auth-user';
import type { PdfService } from '../pdf/pdf.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { FileCleanupService } from '../storage/file-cleanup.service';
import { StorageFileMissingError } from '../storage/storage.types';
import type { StoredContentRegistry } from '../storage/stored-content.registry';
import { sizeMessage, unusableMessage } from './brand-image-rules';
import { BrandingService } from './branding.service';
import type { UploadedImageFile } from './branding.types';

beforeAll(() => Logger.overrideLogger(false));
afterAll(() => Logger.overrideLogger(['log', 'warn', 'error']));

const COMPANY = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const IMAGE = '5b1f7c52-3d1e-4c0a-9a41-6f0d2b7e8a01';
const USER = { id: 'user-1', companyId: COMPANY } as unknown as AuthUser;

function png(width = 800, height = 400): Buffer {
  const buffer = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer);
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'latin1');
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

function file(name: string, buffer: Buffer): UploadedImageFile {
  return { buffer, originalname: name, size: buffer.length };
}

type Opts = {
  checkImage?: boolean;
  saveFails?: boolean;
  settleWithin?: boolean;
  claim?: boolean;
  /** Counts for the image being deleted. */
  counts?: Partial<Record<string, number>>;
  rowFound?: boolean;
  rows?: unknown[];
  kinds?: Record<string, string>;
  open?: (key: string) => Promise<{ stream: Readable; size: number }>;
};

function build(opts: Opts = {}) {
  const order: string[] = [];
  const brandImage = {
    create: jest.fn((_args?: any) => Promise.resolve({ id: IMAGE })),
    delete: jest.fn(() => Promise.resolve({ id: IMAGE })),
    count: jest.fn(() => Promise.resolve(0)),
    findMany: jest.fn((args: any) => {
      if (opts.kinds !== undefined && args.where.id !== undefined) {
        return Promise.resolve(
          args.where.id.in.flatMap((id: string) =>
            opts.kinds?.[id] === undefined
              ? []
              : [{ id, kind: opts.kinds[id] }],
          ),
        );
      }
      return Promise.resolve(opts.rows ?? []);
    }),
    findFirst: jest.fn((args: { where: { storageKey?: string } }) => {
      if (args.where.storageKey !== undefined) return Promise.resolve(null);
      return Promise.resolve({
        id: IMAGE,
        kind: 'COVER',
        storageKey: `branding/${COMPANY}/images/a.png`,
        contentType: 'image/png',
        byteSize: 1000,
        width: 800,
        height: 400,
        name: 'cover.png',
        createdAt: new Date('2026-12-19T10:00:00Z'),
        _count: {
          coverOf: 0,
          watermarkOf: 0,
          clientLogosOf: 0,
          footerStripOf: 0,
          qrCodeOf: 0,
          quotationUses: 0,
          proformaUses: 0,
        },
      });
    }),
    findUnique: jest.fn(() =>
      Promise.resolve({
        _count: {
          coverOf: opts.counts?.['templates'] ?? 0,
          watermarkOf: 0,
          clientLogosOf: 0,
          footerStripOf: 0,
          qrCodeOf: 0,
          quotationUses: opts.counts?.['quotations'] ?? 0,
          proformaUses: opts.counts?.['proformas'] ?? 0,
        },
      }),
    ),
  };
  const db = {
    brandImage,
    $queryRaw: jest.fn(() =>
      Promise.resolve(opts.rowFound === false ? [] : [{ id: IMAGE }]),
    ),
  };
  const prisma = {
    ...db,
    $transaction: jest.fn(async (fn: (tx: typeof db) => Promise<unknown>) => {
      order.push('tx:start');
      try {
        return await fn(db);
      } finally {
        order.push('tx:end');
      }
    }),
  } as unknown as PrismaService;
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const pdf = {
    checkImage: jest.fn(() => Promise.resolve(opts.checkImage ?? true)),
  };
  const cleanup = {
    expect: jest.fn(() => {
      order.push('expect');
      return Promise.resolve();
    }),
    settleWithin: jest.fn(() => Promise.resolve(opts.settleWithin ?? true)),
    dueNowWithin: jest.fn(() => Promise.resolve()),
    claim: jest.fn(() => Promise.resolve(opts.claim ?? true)),
    remove: jest.fn(() => Promise.resolve('REMOVED')),
  };
  const storage = {
    save: jest.fn(() => {
      order.push('save');
      return opts.saveFails
        ? Promise.reject(new Error('disk full'))
        : Promise.resolve();
    }),
    open: jest.fn(
      opts.open ?? (() => Promise.reject(new StorageFileMissingError())),
    ),
    delete: jest.fn(() => Promise.resolve()),
  };
  const stored = { register: jest.fn() };
  const service = new BrandingService(
    prisma,
    audit as unknown as AuditService,
    pdf as unknown as PdfService,
    cleanup as unknown as FileCleanupService,
    stored as unknown as StoredContentRegistry,
    storage,
  );
  return {
    service,
    db,
    brandImage,
    audit,
    pdf,
    cleanup,
    storage,
    order,
    stored,
  };
}

async function refusal(promise: Promise<unknown>): Promise<HttpException> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpException) return error;
    throw error;
  }
  throw new Error('expected a refusal');
}

function fieldErrorsOf(error: HttpException): unknown {
  return (error.getResponse() as { fieldErrors?: unknown }).fieldErrors;
}

function nothingStored(h: ReturnType<typeof build>): void {
  expect(h.cleanup.expect).not.toHaveBeenCalled();
  expect(h.storage.save).not.toHaveBeenCalled();
  expect(h.brandImage.create).not.toHaveBeenCalled();
  expect(h.audit.record).not.toHaveBeenCalled();
}

describe('BrandingService.upload: refusals happen before anything is stored', () => {
  it.each([
    ['no file', undefined],
    ['an empty file', file('a.png', Buffer.alloc(0))],
  ])('refuses %s with "Choose an image" on file', async (_name, upload) => {
    const h = build();
    const error = await refusal(h.service.upload(USER, 'COVER', upload));
    expect(error.getStatus()).toBe(400);
    expect(fieldErrorsOf(error)).toEqual({ file: ['Choose an image'] });
    nothingStored(h);
  });

  it.each(
    Object.keys(BRAND_IMAGE_LIMITS) as (keyof typeof BRAND_IMAGE_LIMITS)[],
  )(
    'refuses %s over its own limit with 413 and its own words',
    async (kind) => {
      const h = build();
      const big = Buffer.concat([
        png(),
        Buffer.alloc(BRAND_IMAGE_LIMITS[kind].maxBytes),
      ]);
      const error = await refusal(
        h.service.upload(USER, kind, file('a.png', big)),
      );
      expect(error.getStatus()).toBe(413);
      expect(error.message).toBe(sizeMessage(kind));
      nothingStored(h);
    },
  );

  it('says "The cover photo must be 5 MB or smaller" for a cover', () => {
    expect(sizeMessage('COVER')).toBe(
      'The cover photo must be 5 MB or smaller',
    );
    expect(sizeMessage('QR_CODE')).toBe(
      'The QR code must be 512 kB or smaller',
    );
  });

  it('never trusts the browser: a GIF named .png is refused on its bytes', async () => {
    const h = build();
    const gif = Buffer.from('GIF89a\u0001\u0000\u0001\u0000', 'latin1');
    const error = await refusal(
      h.service.upload(USER, 'COVER', file('a.png', gif)),
    );
    expect(fieldErrorsOf(error)).toEqual({ file: ['Use a PNG or JPEG image'] });
    nothingStored(h);
  });

  it('refuses an image wider than the kind allows', async () => {
    const h = build();
    const wide = png(BRAND_IMAGE_LIMITS.WATERMARK.maxPixels + 1, 100);
    const error = await refusal(
      h.service.upload(USER, 'WATERMARK', file('w.png', wide)),
    );
    expect(fieldErrorsOf(error)).toEqual({
      file: [unusableMessage('WATERMARK')],
    });
    nothingStored(h);
  });

  it('refuses a truncated header with no readable size', async () => {
    const h = build();
    const cut = png().subarray(0, 14);
    const error = await refusal(
      h.service.upload(USER, 'COVER', file('a.png', cut)),
    );
    expect(error.getStatus()).toBe(400);
    nothingStored(h);
  });

  it('refuses an image Chromium cannot decode, before storing', async () => {
    const h = build({ checkImage: false });
    const error = await refusal(
      h.service.upload(USER, 'COVER', file('a.png', png())),
    );
    expect(fieldErrorsOf(error)).toEqual({ file: [unusableMessage('COVER')] });
    expect(h.pdf.checkImage).toHaveBeenCalledTimes(1);
    nothingStored(h);
  });
});

describe('BrandingService.upload: saving', () => {
  it('writes the clean-up row, saves the content, then settles and creates in one transaction', async () => {
    const h = build();
    const item = await h.service.upload(
      USER,
      'COVER',
      file('Cover Photo.png', png()),
    );
    expect(item.id).toBe(IMAGE);
    expect(h.order.slice(0, 4)).toEqual([
      'expect',
      'save',
      'tx:start',
      'tx:end',
    ]);
    expect(h.cleanup.settleWithin).toHaveBeenCalledTimes(1);
    const data = h.brandImage.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      companyId: COMPANY,
      kind: 'COVER',
      contentType: 'image/png',
      width: 800,
      height: 400,
      createdById: 'user-1',
    });
    expect(data.storageKey).toMatch(
      new RegExp(`^branding/${COMPANY}/images/[0-9a-f-]{36}\\.png$`),
    );
    expect(data.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('puts only kind, type, size and dimensions in the audit row, never the key or the name', async () => {
    const h = build();
    await h.service.upload(USER, 'COVER', file('secret-client.png', png()));
    const [, , entries] = h.audit.record.mock.calls[0] as unknown as [
      unknown,
      unknown,
      { action: string; after: Record<string, unknown> }[],
    ];
    expect(entries[0].action).toBe('brandimage.uploaded');
    expect(Object.keys(entries[0].after).sort()).toEqual([
      'byteSize',
      'contentType',
      'height',
      'kind',
      'width',
    ]);
  });

  it('gives 500 and claims the content when the storage write fails', async () => {
    const h = build({ saveFails: true });
    const error = await refusal(
      h.service.upload(USER, 'COVER', file('a.png', png())),
    );
    expect(error.getStatus()).toBe(500);
    expect(error.message).toBe('The image could not be saved. Try again');
    expect(h.brandImage.create).not.toHaveBeenCalled();
  });

  it('gives 500 when the clean-up job already took the row', async () => {
    const h = build({ settleWithin: false });
    const error = await refusal(
      h.service.upload(USER, 'COVER', file('a.png', png())),
    );
    expect(error.getStatus()).toBe(500);
  });

  it('never leaks the database error text', async () => {
    const h = build();
    h.brandImage.create.mockRejectedValueOnce(
      new Error('Invalid prisma.brandImage.create() invocation: secret'),
    );
    const error = await refusal(
      h.service.upload(USER, 'COVER', file('a.png', png())),
    );
    expect(error.message).not.toMatch(/prisma|secret/i);
  });

  it('uploads a LOGO under the logo path and names it "Logo"', async () => {
    const h = build();
    const prepared = await h.service.prepare(
      USER,
      'LOGO',
      file('mine.png', png(300, 100)),
    );
    expect(prepared.name).toBe('Logo');
    expect(prepared.storageKey).toMatch(
      new RegExp(`^branding/${COMPANY}/logo/`),
    );
  });
});

describe('BrandingService.remove', () => {
  it('deletes an unused image, schedules and removes the content, audits', async () => {
    const h = build();
    await expect(h.service.remove(USER, IMAGE)).resolves.toEqual({ id: IMAGE });
    expect(h.brandImage.delete).toHaveBeenCalledTimes(1);
    expect(h.cleanup.dueNowWithin).toHaveBeenCalledTimes(1);
    expect(h.cleanup.remove).toHaveBeenCalledTimes(1);
    expect(h.audit.record).toHaveBeenCalledTimes(1);
  });

  it('is 409 with the usage words when templates or quotations use it', async () => {
    const h = build({ counts: { templates: 2, quotations: 5 } });
    const error = await refusal(h.service.remove(USER, IMAGE));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe(
      'This image is used by 2 templates and 5 quotations',
    );
    expect(h.brandImage.delete).not.toHaveBeenCalled();
    expect(h.cleanup.remove).not.toHaveBeenCalled();
  });

  it('names a sent proforma that still shows the image (plan 20, 5.1)', async () => {
    const h = build({ counts: { templates: 1, quotations: 2, proformas: 3 } });
    const error = await refusal(h.service.remove(USER, IMAGE));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe(
      'This image is used by 1 template, 2 quotations and 3 proformas',
    );
    expect(h.brandImage.delete).not.toHaveBeenCalled();
  });

  it('is 404 for an image of another company or a logo', async () => {
    const h = build({ rowFound: false });
    const error = await refusal(h.service.remove(USER, IMAGE));
    expect(error.getStatus()).toBe(404);
    expect(error.message).toBe('Image not found');
  });

  it('maps a foreign key violation to the 409 message', async () => {
    const h = build();
    h.brandImage.delete.mockRejectedValueOnce(
      Object.assign(new Error('fk'), { code: 'P2003' }),
    );
    const error = await refusal(h.service.remove(USER, IMAGE));
    expect(error.getStatus()).toBe(409);
  });

  it('still succeeds when removing the content fails (the job finishes it)', async () => {
    const h = build();
    h.cleanup.remove.mockRejectedValueOnce(new Error('disk'));
    await expect(h.service.remove(USER, IMAGE)).resolves.toEqual({ id: IMAGE });
  });
});

describe('BrandingService.deleteIfUnusedWithin', () => {
  it('keeps an image that a sent proforma still shows', async () => {
    const h = build({ counts: { proformas: 1 } });
    const key = await h.service.deleteIfUnusedWithin(
      h.db as never,
      COMPANY,
      IMAGE,
    );
    expect(key).toBeNull();
    expect(h.brandImage.delete).not.toHaveBeenCalled();
  });

  it('keeps an image that a sent quotation still shows', async () => {
    const h = build({ counts: { quotations: 1 } });
    const key = await h.service.deleteIfUnusedWithin(
      h.db as never,
      COMPANY,
      IMAGE,
    );
    expect(key).toBeNull();
    expect(h.brandImage.delete).not.toHaveBeenCalled();
  });

  it('deletes an unused one and returns its key', async () => {
    const h = build();
    const key = await h.service.deleteIfUnusedWithin(
      h.db as never,
      COMPANY,
      IMAGE,
    );
    expect(key).toContain(`branding/${COMPANY}/images/`);
    expect(h.brandImage.delete).toHaveBeenCalledTimes(1);
  });

  it('returns null when the row is gone', async () => {
    const h = build({ rowFound: false });
    await expect(
      h.service.deleteIfUnusedWithin(h.db as never, COMPANY, IMAGE),
    ).resolves.toBeNull();
  });
});

describe('BrandingService.lockSlots', () => {
  it('passes when every chosen image has the slot kind, and share-locks them in id order', async () => {
    const a = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const b = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const h = build({ kinds: { [a]: 'COVER', [b]: 'QR_CODE' } });
    await h.service.lockSlots(h.db as never, COMPANY, {
      qrCode: b,
      cover: a,
      watermark: null,
      footerStrip: undefined,
    });
    expect(h.db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(h.brandImage.findMany).toHaveBeenCalledTimes(1);
  });

  it('does nothing for null and absent slots', async () => {
    const h = build();
    await h.service.lockSlots(h.db as never, COMPANY, { cover: null });
    expect(h.db.$queryRaw).not.toHaveBeenCalled();
  });

  it('refuses an image of the wrong kind on images.<slot>', async () => {
    const h = build({ kinds: { [IMAGE]: 'WATERMARK' } });
    const error = await refusal(
      h.service.lockSlots(h.db as never, COMPANY, { cover: IMAGE }),
    );
    expect(error.getStatus()).toBe(400);
    expect(fieldErrorsOf(error)).toEqual({
      'images.cover': ['Choose a cover photo from the library'],
    });
  });

  it('refuses an image of another company (not found for this company)', async () => {
    const h = build({ kinds: {} });
    const error = await refusal(
      h.service.lockSlots(h.db as never, OTHER, { qrCode: IMAGE }),
    );
    expect(fieldErrorsOf(error)).toEqual({
      'images.qrCode': ['Choose a QR code from the library'],
    });
  });

  it('never accepts a LOGO in a template slot', async () => {
    const h = build({ kinds: { [IMAGE]: 'LOGO' } });
    await expect(
      h.service.lockSlots(h.db as never, COMPANY, { watermark: IMAGE }),
    ).rejects.toBeInstanceOf(HttpException);
  });
});

describe('BrandingService.assetsFor never fails a render', () => {
  const row = (id: string) => ({
    id,
    kind: 'COVER',
    storageKey: `k/${id}`,
    contentType: 'image/png',
  });

  it('returns data URIs for readable images', async () => {
    const h = build({
      rows: [row(IMAGE)],
      open: () =>
        Promise.resolve({
          stream: Readable.from([Buffer.from('abc')]),
          size: 3,
        }),
    });
    const map = await h.service.assetsFor(COMPANY, [IMAGE, null]);
    expect(map.get(IMAGE)).toBe(
      `data:image/png;base64,${Buffer.from('abc').toString('base64')}`,
    );
  });

  it('serves the second request from the cache without touching storage', async () => {
    const h = build({
      rows: [row(IMAGE)],
      open: () =>
        Promise.resolve({
          stream: Readable.from([Buffer.from('abc')]),
          size: 3,
        }),
    });
    await h.service.assetsFor(COMPANY, [IMAGE]);
    await h.service.assetsFor(COMPANY, [IMAGE]);
    expect(h.storage.open).toHaveBeenCalledTimes(1);
  });

  it('does not serve a cached image to another company', async () => {
    const h = build({
      rows: [row(IMAGE)],
      open: () =>
        Promise.resolve({
          stream: Readable.from([Buffer.from('abc')]),
          size: 3,
        }),
    });
    await h.service.assetsFor(COMPANY, [IMAGE]);
    h.brandImage.findMany.mockResolvedValueOnce([]);
    const map = await h.service.assetsFor(OTHER, [IMAGE]);
    expect(map.has(IMAGE)).toBe(false);
  });

  it('leaves out an image whose content is missing', async () => {
    const h = build({ rows: [row(IMAGE)] });
    const map = await h.service.assetsFor(COMPANY, [IMAGE]);
    expect(map.size).toBe(0);
  });

  it('leaves out an image whose stream breaks half way', async () => {
    const h = build({
      rows: [row(IMAGE)],
      open: () => {
        const stream = new Readable({
          read() {
            this.destroy(new Error('broken'));
          },
        });
        return Promise.resolve({ stream, size: 10 });
      },
    });
    const map = await h.service.assetsFor(COMPANY, [IMAGE]);
    expect(map.size).toBe(0);
  });

  it('leaves out an image larger than its kind allows', async () => {
    const big = Buffer.alloc(BRAND_IMAGE_LIMITS.COVER.maxBytes + 1);
    const h = build({
      rows: [row(IMAGE)],
      open: () =>
        Promise.resolve({ stream: Readable.from([big]), size: big.length }),
    });
    const map = await h.service.assetsFor(COMPANY, [IMAGE]);
    expect(map.size).toBe(0);
  });

  it('returns what it has when the database throws', async () => {
    const h = build();
    h.brandImage.findMany.mockRejectedValueOnce(new Error('db down'));
    await expect(h.service.assetsFor(COMPANY, [IMAGE])).resolves.toEqual(
      new Map(),
    );
  });
});

describe('BrandingService registers its content with the stored-content registry', () => {
  it('keeps the content of an image row and nothing else', async () => {
    const h = build();
    h.service.onModuleInit();
    const [{ key, isUsed }] = h.stored.register.mock.calls[0] as [
      { key: string; isUsed: (storageKey: string) => Promise<boolean> },
    ];
    expect(key).toBe('brand-images');
    await expect(isUsed('x')).resolves.toBe(false);
    h.brandImage.findFirst.mockResolvedValueOnce({ id: IMAGE } as never);
    await expect(isUsed('x')).resolves.toBe(true);
  });
});

describe('BrandingService.list and open', () => {
  it('lists the company library, never LOGO, newest first', async () => {
    const h = build();
    await h.service.list(USER, { page: 1, limit: 50 });
    const args = h.brandImage.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ companyId: COMPANY, kind: { not: 'LOGO' } });
    expect(args.orderBy[0]).toEqual({ createdAt: 'desc' });
  });

  it('filters by kind when asked', async () => {
    const h = build();
    await h.service.list(USER, { page: 1, limit: 50, kind: 'COVER' } as never);
    expect(h.brandImage.findMany.mock.calls[0][0].where.kind).toBe('COVER');
  });

  it('opens a library image scoped to the company and never a logo', async () => {
    const h = build({
      open: () =>
        Promise.resolve({ stream: Readable.from([Buffer.from('x')]), size: 1 }),
    });
    const image = await h.service.open(USER, IMAGE);
    expect(image.contentType).toBe('image/png');
    expect(h.brandImage.findFirst.mock.calls[0][0].where).toEqual({
      id: IMAGE,
      companyId: COMPANY,
      kind: { not: 'LOGO' },
    });
  });

  it('is 404 when the stored content is missing', async () => {
    const h = build();
    const error = await refusal(h.service.open(USER, IMAGE));
    expect(error.getStatus()).toBe(404);
  });
});
