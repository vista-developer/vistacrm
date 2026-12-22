/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return */
import { ConflictException } from '@nestjs/common';
import { takeOverJob } from './auto-proforma-takeover';

const NOW = new Date('2026-12-21T10:00:00Z');

function tx(
  row: { status: string; leasedUntil: Date | null } | null,
  found = true,
) {
  return {
    $queryRaw: jest.fn(() =>
      Promise.resolve(found ? [{ quotationId: 'q1' }] : []),
    ),
    autoProforma: {
      findUnique: jest.fn(() => Promise.resolve(row)),
      update: jest.fn(() => Promise.resolve({})),
    },
  } as any;
}

const by = { proformaId: 'p1' };

describe('takeOverJob', () => {
  it('does nothing when there is no job', async () => {
    const t = tx(null, false);
    await takeOverJob(t, 'c1', by, 'WRITE', NOW);
    expect(t.autoProforma.update).not.toHaveBeenCalled();
  });

  it('is a 409 while the job holds a lease, with the words for what it is doing', async () => {
    const lease = new Date(NOW.getTime() + 60_000);
    await expect(
      takeOverJob(
        tx({ status: 'PENDING', leasedUntil: lease }),
        'c1',
        by,
        'WRITE',
        NOW,
      ),
    ).rejects.toThrow(ConflictException);
    await expect(
      takeOverJob(
        tx({ status: 'PENDING', leasedUntil: lease }),
        'c1',
        { quotationId: 'q1' },
        'CREATE',
        NOW,
      ),
    ).rejects.toThrow(/being made right now/);
  });

  it('ends a waiting job as STAFF, also one whose lease ran out', async () => {
    for (const leasedUntil of [null, new Date(NOW.getTime() - 1)]) {
      const t = tx({ status: 'PENDING', leasedUntil });
      await takeOverJob(t, 'c1', by, 'EDIT', NOW);
      expect(t.autoProforma.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'DONE', reason: 'STAFF' }),
        }),
      );
    }
  });

  it('ends a call for attention on a write but not on an edit', async () => {
    const write = tx({ status: 'NEEDS_ATTENTION', leasedUntil: null });
    await takeOverJob(write, 'c1', by, 'WRITE', NOW);
    expect(write.autoProforma.update).toHaveBeenCalled();
    const edit = tx({ status: 'NEEDS_ATTENTION', leasedUntil: null });
    await takeOverJob(edit, 'c1', by, 'EDIT', NOW);
    expect(edit.autoProforma.update).not.toHaveBeenCalled();
  });

  it('leaves a finished job alone', async () => {
    const t = tx({ status: 'DONE', leasedUntil: null });
    await takeOverJob(t, 'c1', by, 'WRITE', NOW);
    expect(t.autoProforma.update).not.toHaveBeenCalled();
  });
});
