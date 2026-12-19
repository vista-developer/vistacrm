/* eslint-disable @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unnecessary-type-assertion */
import { HttpException, Logger } from '@nestjs/common';
import { Readable } from 'node:stream';
import type { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/types/auth-user';
import type { PdfService } from '../pdf/pdf.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { FileCleanupService } from '../storage/file-cleanup.service';
import {
  StorageFileMissingError,
  type StorageProvider,
} from '../storage/storage.types';
import type { StoredContentRegistry } from '../storage/stored-content.registry';
import { SettingsService } from './settings.service';
import type { UploadedLogoFile } from './settings.types';

beforeAll(() => Logger.overrideLogger(false));
afterAll(() => Logger.overrideLogger(['log', 'warn', 'error']));

const COMPANY = '11111111-1111-4111-8111-111111111111';
const USER = { id: 'user-1', companyId: COMPANY } as unknown as AuthUser;
const OLD_KEY = `branding/${COMPANY}/logo/old.png`;

function png(width = 320, height = 120): Buffer {
  const buffer = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer);
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'latin1');
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

function jpeg(width = 300, height = 100): Buffer {
  const frame = Buffer.alloc(19);
  frame[0] = 0xff;
  frame[1] = 0xc0;
  frame.writeUInt16BE(17, 2);
  frame[4] = 8;
  frame.writeUInt16BE(height, 5);
  frame.writeUInt16BE(width, 7);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]),
    frame,
  ]);
}

function file(name: string, buffer: Buffer): UploadedLogoFile {
  return { buffer, originalname: name, size: buffer.length };
}

const STORED_LOGO = {
  storageKey: OLD_KEY,
  contentType: 'image/png',
  byteSize: 100,
  width: 10,
  height: 10,
  uploadedAt: '2026-12-01T00:00:00.000Z',
};

type Opts = {
  /** The stored COMPANY_BRANDING value; undefined means no row. */
  branding?: unknown;
  checkLogo?: boolean;
  saveFails?: boolean;
  settleWithin?: boolean;
  claim?: boolean;
  open?: () => Promise<{ stream: Readable; size: number }>;
  findUniqueFails?: boolean;
};

function build(opts: Opts = {}) {
  const store = new Map<string, unknown>();
  if (opts.branding !== undefined) store.set('COMPANY_BRANDING', opts.branding);
  const keyOf = (args: unknown): string =>
    (args as { where: { companyId_key: { key: string } } }).where.companyId_key
      .key;
  const db = {
    $executeRaw: jest.fn(() => Promise.resolve(1)),
    setting: {
      findUnique: jest.fn((args: unknown) => {
        if (opts.findUniqueFails) return Promise.reject(new Error('db down'));
        const key = keyOf(args);
        return Promise.resolve(
          store.has(key)
            ? { id: `id-${key}`, value: store.get(key), updatedAt: new Date() }
            : null,
        );
      }),
      findMany: jest.fn(() => Promise.resolve([])),
      upsert: jest.fn((args: { create: { key: string; value: unknown } }) => {
        store.set(args.create.key, args.create.value);
        return Promise.resolve({ id: `id-${args.create.key}` });
      }),
      update: jest.fn(
        (args: { where: { id: string }; data: { value: unknown } }) => {
          store.set(args.where.id.replace('id-', ''), args.data.value);
          return Promise.resolve({ id: args.where.id });
        },
      ),
    },
    company: {
      findUnique: jest.fn(() => Promise.resolve({ name: 'Vista' })),
    },
  };
  const order: string[] = [];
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
    checkLogo: jest.fn(() => Promise.resolve(opts.checkLogo ?? true)),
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
  const service = new SettingsService(
    prisma,
    audit as unknown as AuditService,
    pdf as unknown as PdfService,
    cleanup as unknown as FileCleanupService,
    stored as unknown as StoredContentRegistry,
    storage as unknown as StorageProvider,
  );
  return { service, db, store, audit, pdf, cleanup, storage, order, stored };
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
  expect(h.db.setting.upsert).not.toHaveBeenCalled();
  expect(h.audit.record).not.toHaveBeenCalled();
}

describe('SettingsService.uploadLogo: refusals happen before anything is stored', () => {
  it.each([
    ['no file', undefined],
    ['an empty file', file('logo.png', Buffer.alloc(0))],
  ])('refuses %s with "Choose an image" on file', async (_name, upload) => {
    const h = build();
    const error = await refusal(h.service.uploadLogo(USER, upload));
    expect(error.getStatus()).toBe(400);
    expect(fieldErrorsOf(error)).toEqual({ file: ['Choose an image'] });
    nothingStored(h);
  });

  it('refuses a file over 1 MB with 413 and the logo words', async () => {
    const h = build();
    const big = Buffer.concat([png(), Buffer.alloc(1024 * 1024)]);
    const error = await refusal(h.service.uploadLogo(USER, file('l.png', big)));
    expect(error.getStatus()).toBe(413);
    expect(error.message).toBe('The logo must be 1 MB or smaller');
    nothingStored(h);
  });

  it('accepts exactly 1 MB (the size check is not off by one)', async () => {
    const h = build();
    const exact = Buffer.concat([png(), Buffer.alloc(1024 * 1024 - 33)]);
    expect(exact.length).toBe(1024 * 1024);
    await h.service.uploadLogo(USER, file('l.png', exact));
    expect(h.storage.save).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['JPEG bytes named .png', file('logo.png', jpeg())],
    ['PNG bytes named .jpg', file('logo.jpg', png())],
    ['PNG bytes named .jpeg', file('logo.jpeg', png())],
    ['a PDF named .jpg', file('logo.jpg', Buffer.from('%PDF-1.7\n%âãÏÓ\n'))],
    [
      'WebP bytes named .png',
      file(
        'logo.png',
        Buffer.concat([
          Buffer.from('RIFF'),
          Buffer.from([0x24, 0, 0, 0]),
          Buffer.from('WEBPVP8 '),
          Buffer.alloc(40),
        ]),
      ),
    ],
    ['SVG text named .png', file('logo.png', Buffer.from('<svg xmlns="x"/>'))],
    ['an SVG named .svg', file('logo.svg', Buffer.from('<svg xmlns="x"/>'))],
    ['a text file named .png', file('logo.png', Buffer.from('hello world'))],
    ['a WebP named .webp', file('logo.webp', Buffer.alloc(64))],
    ['PNG bytes with no extension', file('logo', png())],
  ])('refuses %s with "Use a PNG or JPEG image"', async (_name, upload) => {
    const h = build();
    const error = await refusal(h.service.uploadLogo(USER, upload));
    expect(error.getStatus()).toBe(400);
    expect(fieldErrorsOf(error)).toEqual({
      file: ['Use a PNG or JPEG image'],
    });
    nothingStored(h);
  });

  it('never trusts the browser: the real bytes decide even for a .png upload of a GIF', async () => {
    const h = build();
    const error = await refusal(
      h.service.uploadLogo(USER, file('logo.png', Buffer.from('GIF89a......'))),
    );
    expect(error.getStatus()).toBe(400);
    nothingStored(h);
  });

  it.each([
    ['wider than 4000 px', png(4001, 100)],
    ['taller than 4000 px', png(100, 4001)],
    ['a PNG with a zero size', png(0, 10)],
  ])('refuses %s as an unusable image', async (_name, buffer) => {
    const h = build();
    const error = await refusal(
      h.service.uploadLogo(USER, file('logo.png', buffer)),
    );
    expect(error.getStatus()).toBe(400);
    expect(fieldErrorsOf(error)).toEqual({
      file: [
        "This image can't be used. Save it as a standard PNG or JPEG, at most 4000 pixels wide",
      ],
    });
    nothingStored(h);
  });

  it('refuses a truncated header with no readable size', async () => {
    const h = build();
    const error = await refusal(
      h.service.uploadLogo(USER, file('logo.png', png().subarray(0, 14))),
    );
    expect(error.getStatus()).toBe(400);
    nothingStored(h);
  });

  it('accepts 4000 x 4000 exactly', async () => {
    const h = build();
    await h.service.uploadLogo(USER, file('logo.png', png(4000, 4000)));
    expect(h.storage.save).toHaveBeenCalled();
  });

  it('refuses an image pdfkit cannot draw (trial draw fails) before storing', async () => {
    const h = build({ checkLogo: false });
    const error = await refusal(
      h.service.uploadLogo(USER, file('logo.png', png())),
    );
    expect(error.getStatus()).toBe(400);
    expect(h.pdf.checkLogo).toHaveBeenCalledTimes(1);
    nothingStored(h);
  });
});

describe('SettingsService.uploadLogo: saving', () => {
  it('stores the content before the transaction and settles the clean-up row inside it', async () => {
    const h = build();
    await h.service.uploadLogo(USER, file('Logo.PNG', png(320, 120)));
    expect(h.order).toEqual(['expect', 'save', 'tx:start', 'tx:end']);
    const key = (h.cleanup.expect.mock.calls[0] as unknown as [string])[0];
    expect(key).toMatch(
      new RegExp(`^branding/${COMPANY}/logo/[0-9a-f-]{36}\\.png$`),
    );
    expect(h.storage.save).toHaveBeenCalledWith(
      key,
      expect.any(Buffer),
      'image/png',
    );
    expect(h.cleanup.settleWithin).toHaveBeenCalledWith(expect.anything(), key);
    expect(h.cleanup.dueNowWithin).not.toHaveBeenCalled();
    const value = h.store.get('COMPANY_BRANDING') as {
      logo: Record<string, unknown>;
    };
    expect(value.logo).toMatchObject({
      storageKey: key,
      contentType: 'image/png',
      width: 320,
      height: 120,
    });
  });

  it('uses the .jpg extension and image/jpeg for a JPEG', async () => {
    const h = build();
    await h.service.uploadLogo(USER, file('logo.jpeg', jpeg(300, 100)));
    const key = (h.cleanup.expect.mock.calls[0] as unknown as [string])[0];
    expect(key).toMatch(/\.jpg$/);
    expect(h.storage.save).toHaveBeenCalledWith(
      key,
      expect.any(Buffer),
      'image/jpeg',
    );
  });

  it('never puts the storage key or file name in the audit row or the answer', async () => {
    const h = build();
    const result = await h.service.uploadLogo(
      USER,
      file('secret-name.png', png(320, 120)),
    );
    const key = (h.cleanup.expect.mock.calls[0] as unknown as [string])[0];
    expect(JSON.stringify(h.audit.record.mock.calls)).not.toContain(key);
    expect(JSON.stringify(h.audit.record.mock.calls)).not.toContain(
      'secret-name',
    );
    expect(h.audit.record.mock.calls[0]).toEqual([
      expect.anything(),
      USER,
      [
        {
          action: 'setting.updated',
          entityId: 'id-COMPANY_BRANDING',
          before: { logo: null },
          after: {
            logo: {
              contentType: 'image/png',
              byteSize: 33,
              width: 320,
              height: 120,
            },
          },
        },
      ],
    ]);
    expect(JSON.stringify(result)).not.toContain(key);
    expect(JSON.stringify(result)).not.toContain('storageKey');
    expect(result.logo).toMatchObject({ contentType: 'image/png', width: 320 });
  });

  it('on replace hands the old content to the clean-up job and audits before and after', async () => {
    const h = build({ branding: { logo: STORED_LOGO } });
    await h.service.uploadLogo(USER, file('new.png', png(200, 80)));
    expect(h.cleanup.dueNowWithin).toHaveBeenCalledWith(
      expect.anything(),
      OLD_KEY,
    );
    const [, , entries] = h.audit.record.mock.calls[0] as unknown as [
      unknown,
      unknown,
      { before: { logo: unknown }; after: { logo: unknown } }[],
    ];
    expect(entries[0]?.before.logo).toEqual({
      contentType: 'image/png',
      byteSize: 100,
      width: 10,
      height: 10,
    });
    expect(entries[0]?.after.logo).toMatchObject({ width: 200, height: 80 });
  });

  it('serialises on the company settings lock', async () => {
    const h = build();
    await h.service.uploadLogo(USER, file('logo.png', png()));
    expect(h.db.$executeRaw).toHaveBeenCalled();
  });

  it('gives 500 and changes nothing when the storage write fails, and claims the content', async () => {
    const h = build({ saveFails: true });
    const error = await refusal(
      h.service.uploadLogo(USER, file('logo.png', png())),
    );
    expect(error.getStatus()).toBe(500);
    expect(error.message).toBe('The logo could not be saved. Try again');
    expect(h.db.setting.upsert).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
    const key = (h.cleanup.expect.mock.calls[0] as unknown as [string])[0];
    expect(h.cleanup.claim).toHaveBeenCalledWith(key);
    expect(h.cleanup.remove).toHaveBeenCalledWith(key);
  });

  it('gives 500 and removes the content when the clean-up job already took the row', async () => {
    const h = build({ settleWithin: false });
    const error = await refusal(
      h.service.uploadLogo(USER, file('logo.png', png())),
    );
    expect(error.getStatus()).toBe(500);
    expect(h.cleanup.claim).toHaveBeenCalledTimes(1);
    expect(h.cleanup.remove).toHaveBeenCalledTimes(1);
  });

  it('removes the new content when the audit write fails inside the transaction', async () => {
    const h = build();
    h.audit.record.mockRejectedValueOnce(new Error('audit down'));
    const error = await refusal(
      h.service.uploadLogo(USER, file('logo.png', png())),
    );
    expect(error.getStatus()).toBe(500);
    expect(h.cleanup.remove).toHaveBeenCalledTimes(1);
  });

  it('returns the saved logo when only the answer was lost (clean-up row already settled)', async () => {
    const h = build();
    // The commit happened, then the read after it failed.
    let reads = 0;
    const original = h.db.setting.findMany.getMockImplementation();
    h.db.setting.findMany.mockImplementation((...args: []) => {
      reads += 1;
      if (reads === 1) return Promise.reject(new Error('connection reset'));
      return original ? original(...args) : Promise.resolve([]);
    });
    h.cleanup.claim.mockResolvedValue(false);
    const result = await h.service.uploadLogo(USER, file('logo.png', png()));
    expect(result.logo).toMatchObject({ contentType: 'image/png' });
    expect(h.cleanup.remove).not.toHaveBeenCalled();
  });
});

describe('SettingsService.removeLogo', () => {
  it('is a 200 that changes nothing when there is no logo', async () => {
    for (const branding of [undefined, { logo: null }]) {
      const h = build({ branding });
      const result = await h.service.removeLogo(USER);
      expect(result.logo).toBeNull();
      expect(h.cleanup.dueNowWithin).not.toHaveBeenCalled();
      expect(h.cleanup.remove).not.toHaveBeenCalled();
      expect(h.audit.record).not.toHaveBeenCalled();
      expect(h.db.setting.update).not.toHaveBeenCalled();
    }
  });

  it('clears the setting, schedules the old content, audits, then removes the content', async () => {
    const h = build({ branding: { logo: STORED_LOGO } });
    const result = await h.service.removeLogo(USER);
    expect(result.logo).toBeNull();
    expect(h.store.get('COMPANY_BRANDING')).toEqual({ logo: null });
    expect(h.cleanup.dueNowWithin).toHaveBeenCalledWith(
      expect.anything(),
      OLD_KEY,
    );
    expect(h.audit.record).toHaveBeenCalledWith(expect.anything(), USER, [
      {
        action: 'setting.updated',
        entityId: 'id-COMPANY_BRANDING',
        before: {
          logo: {
            contentType: 'image/png',
            byteSize: 100,
            width: 10,
            height: 10,
          },
        },
        after: { logo: null },
      },
    ]);
    expect(h.cleanup.remove).toHaveBeenCalledWith(OLD_KEY);
  });

  it('still succeeds when removing the old content fails (the job finishes it)', async () => {
    const h = build({ branding: { logo: STORED_LOGO } });
    h.cleanup.remove.mockRejectedValueOnce(new Error('disk'));
    const result = await h.service.removeLogo(USER);
    expect(result.logo).toBeNull();
  });
});

describe('SettingsService.openLogo', () => {
  it('is 404 "No logo" when none is stored', async () => {
    for (const branding of [undefined, { logo: null }]) {
      const h = build({ branding });
      const error = await refusal(h.service.openLogo(USER));
      expect(error.getStatus()).toBe(404);
      expect(error.message).toBe('No logo');
    }
  });

  it('is 404 "No logo" when the content is missing from storage', async () => {
    const h = build({ branding: { logo: STORED_LOGO } });
    const error = await refusal(h.service.openLogo(USER));
    expect(error.getStatus()).toBe(404);
    expect(error.message).toBe('No logo');
  });

  it('returns the stream with the stored content type', async () => {
    const stream = Readable.from([png()]);
    const h = build({
      branding: { logo: STORED_LOGO },
      open: () => Promise.resolve({ stream, size: 33 }),
    });
    const result = await h.service.openLogo(USER);
    expect(result).toEqual({ stream, contentType: 'image/png', size: 33 });
    expect(h.storage.open).toHaveBeenCalledWith(OLD_KEY);
  });
});

describe('SettingsService.logoBytes never fails a send, a mark-as-sent or a download', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  const warned = (): string =>
    warn.mock.calls.map((call) => String(call[0])).join('\n');

  it('returns null without a warning for no row and for a null logo', async () => {
    expect(await build().service.logoBytes(COMPANY)).toBeNull();
    expect(
      await build({ branding: { logo: null } }).service.logoBytes(COMPANY),
    ).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('returns null and warns for a stored value that does not parse', async () => {
    const h = build({ branding: { logo: { storageKey: 5 } } });
    expect(await h.service.logoBytes(COMPANY)).toBeNull();
    expect(warned()).toContain('reason=invalid');
  });

  it('returns null for StorageFileMissingError, logging the company id and no key', async () => {
    const h = build({ branding: { logo: STORED_LOGO } });
    expect(await h.service.logoBytes(COMPANY)).toBeNull();
    expect(warned()).toContain(
      `[settings:logoBytes] logo skipped company=${COMPANY} reason=missing`,
    );
    expect(warned()).not.toContain(OLD_KEY);
    expect(warned()).not.toContain('old.png');
  });

  it('returns null for any other read error', async () => {
    const h = build({
      branding: { logo: STORED_LOGO },
      open: () => Promise.reject(new Error('EIO')),
    });
    expect(await h.service.logoBytes(COMPANY)).toBeNull();
    expect(warned()).toContain('reason=unreadable');
  });

  it('returns null when the stream breaks half way', async () => {
    const stream = new Readable({
      read() {
        this.push(Buffer.from('abc'));
        this.destroy(new Error('broken'));
      },
    });
    const h = build({
      branding: { logo: STORED_LOGO },
      open: () => Promise.resolve({ stream, size: 3 }),
    });
    expect(await h.service.logoBytes(COMPANY)).toBeNull();
    expect(warned()).toContain('reason=unreadable');
  });

  it('returns null for content larger than the logo limit', async () => {
    const stream = Readable.from([
      Buffer.alloc(600 * 1024),
      Buffer.alloc(600 * 1024),
    ]);
    const h = build({
      branding: { logo: STORED_LOGO },
      open: () => Promise.resolve({ stream, size: 1200 * 1024 }),
    });
    expect(await h.service.logoBytes(COMPANY)).toBeNull();
    expect(warned()).toContain('reason=too_large');
  });

  it('returns null when the database itself throws', async () => {
    const h = build({ findUniqueFails: true });
    expect(await h.service.logoBytes(COMPANY)).toBeNull();
    expect(warned()).toContain('reason=error');
  });

  it('returns the bytes of a readable logo', async () => {
    const bytes = png();
    const h = build({
      branding: { logo: STORED_LOGO },
      open: () =>
        Promise.resolve({ stream: Readable.from([bytes]), size: bytes.length }),
    });
    expect(await h.service.logoBytes(COMPANY)).toEqual(bytes);
  });
});

describe('SettingsService registers the logo with the stored-content registry', () => {
  it('keeps the content of the stored logo and nothing else', async () => {
    const h = build();
    h.service.onModuleInit();
    const [registration] = h.stored.register.mock.calls[0] as unknown as [
      { key: string; isUsed: (key: string) => Promise<boolean> },
    ];
    h.db.setting.findMany.mockResolvedValue([
      { value: { logo: STORED_LOGO } },
      { value: { logo: null } },
      { value: 'garbage' },
    ] as never);
    expect(registration.key).toBe('company-logo');
    expect(await registration.isUsed(OLD_KEY)).toBe(true);
    expect(await registration.isUsed('branding/x/logo/other.png')).toBe(false);
  });
});
