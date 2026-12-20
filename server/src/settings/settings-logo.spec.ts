/* eslint-disable @typescript-eslint/no-unsafe-return */
import { HttpException, Logger } from '@nestjs/common';
import { Readable } from 'node:stream';
import type { AuditService } from '../audit/audit.service';
import type { BrandingService } from '../branding/branding.service';
import type { PreparedImage } from '../branding/branding.types';
import type { AuthUser } from '../common/types/auth-user';
import type { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from './settings.service';

beforeAll(() => Logger.overrideLogger(false));
afterAll(() => Logger.overrideLogger(['log', 'warn', 'error']));

const COMPANY = '11111111-1111-4111-8111-111111111111';
const USER = { id: 'user-1', companyId: COMPANY } as unknown as AuthUser;
const OLD = '5b1f7c52-3d1e-4c0a-9a41-6f0d2b7e8a01';
const NEW = '6c2a8d63-4e2f-4d1b-8b52-7a1e3c8f9b02';
const OLD_KEY = `branding/${COMPANY}/logo/old.png`;

const PREPARED: PreparedImage = {
  kind: 'LOGO',
  storageKey: `branding/${COMPANY}/logo/new.png`,
  contentType: 'image/png',
  byteSize: 1000,
  width: 320,
  height: 120,
  sha256: 'a'.repeat(64),
  name: 'Logo',
};

const INFO = {
  contentType: 'image/png',
  byteSize: 100,
  width: 10,
  height: 10,
  uploadedAt: '2026-12-01T00:00:00.000Z',
};

type Opts = {
  /** The stored COMPANY_BRANDING value; undefined means no row. */
  branding?: unknown;
  prepareFails?: Error;
  oldKey?: string | null;
  survivor?: string | null;
  openLogo?: { stream: Readable; contentType: string; size: number } | null;
};

function build(opts: Opts = {}) {
  const store = new Map<string, unknown>();
  if (opts.branding !== undefined) store.set('COMPANY_BRANDING', opts.branding);
  const keyOf = (args: unknown): string =>
    (args as { where: { companyId_key: { key: string } } }).where.companyId_key
      .key;
  const db = {
    $executeRaw: jest.fn(() => Promise.resolve(1)),
    $queryRaw: jest.fn(() => Promise.resolve([])),
    setting: {
      findUnique: jest.fn((args: unknown) => {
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
  const prisma = {
    ...db,
    $transaction: jest.fn((fn: (tx: typeof db) => Promise<unknown>) => fn(db)),
  } as unknown as PrismaService;
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const images = {
    prepare: jest.fn(() =>
      opts.prepareFails
        ? Promise.reject(opts.prepareFails)
        : Promise.resolve(PREPARED),
    ),
    createWithin: jest.fn(() => Promise.resolve({ id: NEW })),
    deleteIfUnusedWithin: jest.fn(() => Promise.resolve(opts.oldKey ?? null)),
    removeContent: jest.fn(() => Promise.resolve()),
    abandon: jest.fn(() => Promise.resolve(opts.survivor ?? null)),
    logoInfo: jest.fn(() => Promise.resolve(INFO)),
    openLogo: jest.fn(() =>
      Promise.resolve(opts.openLogo === undefined ? null : opts.openLogo),
    ),
  };
  const service = new SettingsService(
    prisma,
    audit as unknown as AuditService,
    images as unknown as BrandingService,
  );
  return { service, db, store, audit, images };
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

const file = {
  buffer: Buffer.alloc(10),
  originalname: 'logo.png',
  size: 10,
};

describe('SettingsService.uploadLogo', () => {
  it('lets BrandingService check and store, then points the setting at the new image', async () => {
    const h = build();
    await h.service.uploadLogo(USER, file);
    expect(h.images.prepare).toHaveBeenCalledWith(USER, 'LOGO', file);
    expect(h.images.createWithin).toHaveBeenCalledTimes(1);
    expect(h.store.get('COMPANY_BRANDING')).toEqual({ logo: { imageId: NEW } });
  });

  it('refuses before anything is written when the image check refuses', async () => {
    const h = build({
      prepareFails: new HttpException('Use a PNG or JPEG image', 400),
    });
    const error = await refusal(h.service.uploadLogo(USER, file));
    expect(error.getStatus()).toBe(400);
    expect(h.db.setting.upsert).not.toHaveBeenCalled();
    expect(h.images.createWithin).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
    expect(h.images.abandon).not.toHaveBeenCalled();
  });

  it('on replace audits before and after with the image id, never a key or file name', async () => {
    const h = build({ branding: { logo: { imageId: OLD } }, oldKey: OLD_KEY });
    await h.service.uploadLogo(USER, file);
    const [, , entries] = h.audit.record.mock.calls[0] as unknown as [
      unknown,
      unknown,
      {
        before: { logo: { imageId: string } };
        after: { logo: { imageId: string } };
      }[],
    ];
    expect(entries[0].before.logo.imageId).toBe(OLD);
    expect(entries[0].after.logo.imageId).toBe(NEW);
    expect(JSON.stringify(entries)).not.toMatch(
      /storageKey|branding\/|logo\.png/,
    );
  });

  it('removes the replaced image content only after the transaction, and only when nothing used it', async () => {
    const h = build({ branding: { logo: { imageId: OLD } }, oldKey: OLD_KEY });
    await h.service.uploadLogo(USER, file);
    expect(h.images.deleteIfUnusedWithin).toHaveBeenCalledWith(
      expect.anything(),
      COMPANY,
      OLD,
    );
    expect(h.images.removeContent).toHaveBeenCalledWith(OLD_KEY);
  });

  it('keeps a replaced logo that a sent quotation still shows (no key to remove)', async () => {
    const h = build({ branding: { logo: { imageId: OLD } }, oldKey: null });
    await h.service.uploadLogo(USER, file);
    expect(h.images.removeContent).toHaveBeenCalledWith(null);
  });

  it('settles the stored content when the transaction fails, and gives a 500 without database text', async () => {
    const h = build();
    h.images.createWithin.mockRejectedValueOnce(
      new Error('Invalid prisma invocation: boom'),
    );
    const error = await refusal(h.service.uploadLogo(USER, file));
    expect(error.getStatus()).toBe(500);
    expect(error.message).not.toMatch(/prisma|boom/i);
    expect(h.images.abandon).toHaveBeenCalledWith(COMPANY, PREPARED);
  });

  it('returns the saved logo when only the answer was lost', async () => {
    const h = build({ survivor: NEW });
    h.store.set('COMPANY_BRANDING', { logo: { imageId: NEW } });
    h.images.createWithin.mockRejectedValueOnce(new Error('lost'));
    await expect(h.service.uploadLogo(USER, file)).resolves.toBeDefined();
  });
});

describe('SettingsService.removeLogo', () => {
  it('is a 200 that changes nothing when there is no logo', async () => {
    const h = build();
    await h.service.removeLogo(USER);
    expect(h.db.setting.update).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
    expect(h.images.removeContent).toHaveBeenCalledWith(null);
  });

  it('clears the setting, deletes the unused image, audits, then removes the content', async () => {
    const h = build({ branding: { logo: { imageId: OLD } }, oldKey: OLD_KEY });
    await h.service.removeLogo(USER);
    expect(h.store.get('COMPANY_BRANDING')).toEqual({ logo: null });
    expect(h.images.deleteIfUnusedWithin).toHaveBeenCalledWith(
      expect.anything(),
      COMPANY,
      OLD,
    );
    expect(h.audit.record).toHaveBeenCalledTimes(1);
    expect(h.images.removeContent).toHaveBeenCalledWith(OLD_KEY);
  });
});

describe('SettingsService.openLogo', () => {
  it('is 404 "No logo" when none is stored', async () => {
    const h = build();
    const error = await refusal(h.service.openLogo(USER));
    expect(error.getStatus()).toBe(404);
    expect(error.message).toBe('No logo');
  });

  it('is 404 "No logo" when the image content is missing', async () => {
    const h = build({ branding: { logo: { imageId: OLD } }, openLogo: null });
    const error = await refusal(h.service.openLogo(USER));
    expect(error.getStatus()).toBe(404);
  });

  it('returns the stream with the stored content type', async () => {
    const stream = Readable.from([Buffer.from('x')]);
    const h = build({
      branding: { logo: { imageId: OLD } },
      openLogo: { stream, contentType: 'image/png', size: 1 },
    });
    const logo = await h.service.openLogo(USER);
    expect(logo.contentType).toBe('image/png');
  });
});

describe('SettingsService.currentLogoImageId never fails a render', () => {
  it('is null for no row and for a null logo', async () => {
    expect(await build().service.currentLogoImageId(COMPANY)).toBeNull();
    expect(
      await build({ branding: { logo: null } }).service.currentLogoImageId(
        COMPANY,
      ),
    ).toBeNull();
  });

  it('returns the image id of the stored logo', async () => {
    const h = build({ branding: { logo: { imageId: OLD } } });
    expect(await h.service.currentLogoImageId(COMPANY)).toBe(OLD);
  });

  it('is null for a stored value that does not parse (the old shape), and when the database throws', async () => {
    const old = build({ branding: { logo: { storageKey: 'x' } } });
    expect(await old.service.currentLogoImageId(COMPANY)).toBeNull();
    const down = build();
    down.db.setting.findUnique.mockRejectedValueOnce(new Error('db down'));
    expect(await down.service.currentLogoImageId(COMPANY)).toBeNull();
  });
});
