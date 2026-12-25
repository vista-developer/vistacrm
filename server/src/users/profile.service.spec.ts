import { BadRequestException, Logger } from '@nestjs/common';
import type { AuthUser } from '../common/types/auth-user';
import { ProfileService } from './profile.service';

beforeAll(() => {
  Logger.overrideLogger(false);
});
afterAll(() => {
  Logger.overrideLogger(['log', 'warn', 'error']);
});

const USER = { id: 'u1', companyId: 'co1' } as AuthUser;

function row(emailSignature: string | null) {
  return {
    id: 'u1',
    name: 'Sam',
    email: 'sam@x.test',
    emailSignature,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-02T00:00:00Z'),
    avatar: null,
    companyRole: { id: 'r1', name: 'Sales', systemRole: null },
    team: null,
    reportingManager: null,
  };
}

function build(stored: string | null) {
  const tx = {
    $queryRaw: jest.fn(() => Promise.resolve([])),
    user: {
      findFirst: jest.fn((args: { select: Record<string, boolean> }) =>
        Promise.resolve(
          'name' in args.select ? row(stored) : { emailSignature: stored },
        ),
      ),
      update: jest.fn(() => Promise.resolve({ id: 'u1' })),
    },
  };
  const prisma = {
    ...tx,
    $transaction: jest.fn((run: (t: typeof tx) => Promise<unknown>) => run(tx)),
  };
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const service = new ProfileService(
    prisma as never,
    audit as never,
    {} as never,
  );
  return { service, tx, audit };
}

describe('ProfileService.update', () => {
  it('writes no audit row and no update when the signature is unchanged', async () => {
    const h = build('Direct: 050');
    const out = await h.service.update(USER, { emailSignature: 'Direct: 050' });
    expect(out.emailSignature).toBe('Direct: 050');
    expect(h.tx.user.update).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
  });

  it('writes user.updated with only emailSignature when it changed', async () => {
    const h = build('Old');
    await h.service.update(USER, { emailSignature: 'New' });
    expect(h.tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { emailSignature: 'New' } }),
    );
    expect(h.audit.record).toHaveBeenCalledWith(expect.anything(), USER, [
      {
        action: 'user.updated',
        entityId: 'u1',
        before: { emailSignature: 'Old' },
        after: { emailSignature: 'New' },
      },
    ]);
  });

  it('clears the signature with null and audits it', async () => {
    const h = build('Old');
    await h.service.update(USER, { emailSignature: null });
    expect(h.audit.record).toHaveBeenCalledWith(expect.anything(), USER, [
      expect.objectContaining({
        after: { emailSignature: null },
        before: { emailSignature: 'Old' },
      }),
    ]);
  });

  it('refuses an empty update', async () => {
    const h = build(null);
    await expect(h.service.update(USER, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('never lets a person edit their own name', async () => {
    const h = build(null);
    const profile = await h.service.get(USER);
    expect(profile.canEditName).toBe(false);
  });
});
