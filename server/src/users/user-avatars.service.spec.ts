import {
  BadRequestException,
  InternalServerErrorException,
  Logger,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PdfBusyError } from '../pdf/pdf.errors';
import { UserAvatarsService } from './user-avatars.service';

beforeAll(() => {
  Logger.overrideLogger(false);
});
afterAll(() => {
  Logger.overrideLogger(['log', 'warn', 'error']);
});

const COMPANY = 'co-1';
const USER = 'user-1';

function png(width: number, height: number): Buffer {
  const buffer = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer);
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'latin1');
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

function webp256(): Buffer {
  const buffer = Buffer.alloc(30);
  buffer.write('RIFF', 0, 'latin1');
  buffer.write('WEBP', 8, 'latin1');
  buffer.write('VP8 ', 12, 'latin1');
  buffer.set([0x9d, 0x01, 0x2a], 23);
  buffer.writeUInt16LE(256, 26);
  buffer.writeUInt16LE(256, 28);
  return buffer;
}

function build() {
  const prisma = {
    userAvatar: { findFirst: jest.fn(() => Promise.resolve(null)) },
  };
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const pdf = {
    squareImage: jest.fn(() =>
      Promise.resolve({ bytes: webp256(), contentType: 'image/webp' as const }),
    ),
  };
  const cleanup = {
    expect: jest.fn(() => Promise.resolve()),
    settleWithin: jest.fn(() => Promise.resolve(true)),
    dueNowWithin: jest.fn(() => Promise.resolve()),
    claim: jest.fn(() => Promise.resolve(true)),
    remove: jest.fn(() => Promise.resolve('REMOVED')),
  };
  const stored = { register: jest.fn() };
  const storage = {
    save: jest.fn(() => Promise.resolve()),
    open: jest.fn(),
  };
  const service = new UserAvatarsService(
    prisma as never,
    audit as never,
    pdf as never,
    cleanup as never,
    stored as never,
    storage as never,
  );
  return { service, prisma, audit, pdf, cleanup, stored, storage };
}

const file = (name: string, buffer: Buffer) => ({
  originalname: name,
  buffer,
  size: buffer.length,
});

describe('UserAvatarsService.prepare', () => {
  it('refuses before anything is stored', async () => {
    const h = build();
    const bad: [string, unknown][] = [
      ['no file', undefined],
      ['empty', file('a.png', Buffer.alloc(0))],
      ['not an image', file('a.png', Buffer.from('%PDF-1.7 hello'))],
      ['a gif name', file('a.gif', png(10, 10))],
      ['too many pixels', file('a.png', png(5000, 100))],
    ];
    for (const [, input] of bad) {
      await expect(
        h.service.prepare(
          COMPANY,
          USER,
          input as Parameters<typeof h.service.prepare>[2],
        ),
      ).rejects.toBeDefined();
    }
    await expect(
      h.service.prepare(
        COMPANY,
        USER,
        file('big.png', Buffer.concat([png(10, 10), Buffer.alloc(2_100_000)])),
      ),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(h.cleanup.expect).not.toHaveBeenCalled();
    expect(h.storage.save).not.toHaveBeenCalled();
    expect(h.pdf.squareImage).not.toHaveBeenCalled();
  });

  it('refuses a picture Chromium cannot decode, and answers 503 when it is busy', async () => {
    const h = build();
    h.pdf.squareImage.mockResolvedValueOnce(null as never);
    await expect(
      h.service.prepare(COMPANY, USER, file('a.png', png(10, 10))),
    ).rejects.toBeInstanceOf(BadRequestException);
    h.pdf.squareImage.mockRejectedValueOnce(new PdfBusyError());
    await expect(
      h.service.prepare(COMPANY, USER, file('a.png', png(10, 10))),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(h.storage.save).not.toHaveBeenCalled();
  });

  it('writes the clean-up row, then stores the re-encoded bytes under a generated key', async () => {
    const h = build();
    const prepared = await h.service.prepare(
      COMPANY,
      USER,
      file('Holiday Photo.PNG', png(300, 200)),
    );
    expect(prepared.storageKey).toMatch(
      /^users\/co-1\/avatars\/user-1\/[0-9a-f-]{36}\.webp$/,
    );
    expect(prepared.storageKey).not.toContain('Holiday');
    expect(prepared.width).toBe(256);
    expect(prepared.sha256).toMatch(/^[0-9a-f]{64}$/);
    const expectOrder = h.cleanup.expect.mock.invocationCallOrder[0] ?? 0;
    const saveOrder = h.storage.save.mock.invocationCallOrder[0] ?? 0;
    expect(expectOrder).toBeLessThan(saveOrder);
  });

  it('calls abandon and answers 500 when the storage write fails', async () => {
    const h = build();
    h.storage.save.mockRejectedValueOnce(new Error('disk full'));
    await expect(
      h.service.prepare(COMPANY, USER, file('a.png', png(10, 10))),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(h.cleanup.claim).toHaveBeenCalledTimes(1);
    expect(h.cleanup.remove).toHaveBeenCalledTimes(1);
  });
});

describe('UserAvatarsService.replaceWithin', () => {
  const prepared = {
    userId: USER,
    storageKey: 'users/co-1/avatars/user-1/new.webp',
    contentType: 'image/webp' as const,
    byteSize: 30,
    width: 256,
    height: 256,
    sha256: 'a'.repeat(64),
  };

  function tx(old: unknown) {
    return {
      userAvatar: {
        findUnique: jest.fn(() => Promise.resolve(old)),
        delete: jest.fn(() => Promise.resolve({ id: 'old' })),
        create: jest.fn(() => Promise.resolve({ id: 'new' })),
      },
    };
  }

  it('swaps the row, marks the old content due, settles the new key and audits without bytes or keys', async () => {
    const h = build();
    const t = tx({
      id: 'old',
      storageKey: 'users/co-1/avatars/user-1/old.webp',
      sha256: 'b'.repeat(64),
    });
    const oldKey = await h.service.replaceWithin(
      t as never,
      { companyId: COMPANY, id: 'admin-1' },
      prepared,
    );
    expect(oldKey).toBe('users/co-1/avatars/user-1/old.webp');
    expect(t.userAvatar.delete).toHaveBeenCalledTimes(1);
    expect(h.cleanup.dueNowWithin).toHaveBeenCalledWith(
      t,
      'users/co-1/avatars/user-1/old.webp',
    );
    const created = (
      t.userAvatar.create.mock.calls[0] as unknown as [
        { data: Record<string, unknown> },
      ]
    )[0].data;
    expect(created.companyId).toBe(COMPANY);
    expect(created.userId).toBe(USER);
    expect(created.createdById).toBe('admin-1');
    expect(h.cleanup.settleWithin).toHaveBeenCalledWith(t, prepared.storageKey);
    const call = h.audit.record.mock.calls[0] as unknown as [
      unknown,
      unknown,
      unknown[],
    ];
    const entry = call[2][0];
    expect(entry).toMatchObject({
      action: 'user.avatar_changed',
      entityId: USER,
      before: { avatarId: 'old', sha256: 'b'.repeat(64) },
      after: {
        avatarId: 'new',
        sha256: prepared.sha256,
        byteSize: 30,
        contentType: 'image/webp',
      },
    });
    expect(JSON.stringify(entry)).not.toContain('users/co-1');
  });

  it('has no before value for a first picture, and fails when the clean-up row was taken', async () => {
    const h = build();
    const first = tx(null);
    await expect(
      h.service.replaceWithin(
        first as never,
        { companyId: COMPANY, id: USER },
        prepared,
      ),
    ).resolves.toBeNull();
    expect(first.userAvatar.delete).not.toHaveBeenCalled();
    const entry = (
      h.audit.record.mock.calls[0] as unknown as [unknown, unknown, object[]]
    )[2][0];
    expect(entry).not.toHaveProperty('before');

    h.cleanup.settleWithin.mockResolvedValueOnce(false);
    await expect(
      h.service.replaceWithin(
        tx(null) as never,
        { companyId: COMPANY, id: USER },
        prepared,
      ),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });
});

describe('UserAvatarsService.removeWithin', () => {
  it('writes nothing when there is no picture', async () => {
    const h = build();
    const t = {
      userAvatar: {
        findUnique: jest.fn(() => Promise.resolve(null)),
        delete: jest.fn(),
      },
    };
    await expect(
      h.service.removeWithin(
        t as never,
        { companyId: COMPANY, id: USER },
        USER,
      ),
    ).resolves.toBeNull();
    expect(t.userAvatar.delete).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
    expect(h.cleanup.dueNowWithin).not.toHaveBeenCalled();
  });

  it('deletes the row, marks the content due and audits the removal', async () => {
    const h = build();
    const t = {
      userAvatar: {
        findUnique: jest.fn(() =>
          Promise.resolve({
            id: 'old',
            storageKey: 'k.webp',
            sha256: 'c'.repeat(64),
          }),
        ),
        delete: jest.fn(() => Promise.resolve({ id: 'old' })),
      },
    };
    await expect(
      h.service.removeWithin(
        t as never,
        { companyId: COMPANY, id: USER },
        USER,
      ),
    ).resolves.toBe('k.webp');
    expect(h.audit.record).toHaveBeenCalledWith(
      t,
      { companyId: COMPANY, id: USER },
      [
        {
          action: 'user.avatar_removed',
          entityId: USER,
          before: { avatarId: 'old', sha256: 'c'.repeat(64) },
        },
      ],
    );
  });
});
