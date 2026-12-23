import { ClientServiceManageService } from './client-service-manage.service';
import type { CLIENT_SERVICE_SELECT } from './service-cycle-views';

type Row = {
  id: string;
  accountId: string;
  serviceId: string;
  frequency: 'MONTHLY' | 'ONE_TIME';
  startDate: Date;
  endDate: Date | null;
  assigneeId: string | null;
  dueMonthsAfter: number | null;
  dueDaysAfter: number | null;
  nextPeriodStart: Date | null;
  status: 'WAITING' | 'ACTIVE' | 'PAUSED' | 'ENDED';
  updatedAt: Date;
  service: {
    id: string;
    name: string;
    archivedAt: null;
    dueMonthsAfter: number;
    dueDaysAfter: number;
  };
  assignee: { id: string; name: string; isActive: boolean } | null;
};

void (undefined as unknown as typeof CLIENT_SERVICE_SELECT);

const day = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

function service(change: Partial<Row> = {}): Row {
  return {
    id: 'cs1',
    accountId: 'a1',
    serviceId: 's1',
    frequency: 'MONTHLY',
    startDate: day('2027-01-01'),
    endDate: null,
    assigneeId: 'u1',
    dueMonthsAfter: null,
    dueDaysAfter: null,
    nextPeriodStart: day('2027-04-01'),
    status: 'ACTIVE',
    updatedAt: new Date('2027-01-03T10:00:00.000Z'),
    service: {
      id: 's1',
      name: 'Bookkeeping',
      archivedAt: null,
      dueMonthsAfter: 0,
      dueDaysAfter: 15,
    },
    assignee: { id: 'u1', name: 'Asha', isActive: true },
    ...change,
  };
}

const user = {
  id: 'admin',
  companyId: 'c1',
  company: { id: 'c1', name: 'Firm', timezone: 'Asia/Dubai' },
  companyRole: {
    id: 'r',
    code: 'SUPER_ADMIN',
    name: 'x',
    systemRole: 'SUPER_ADMIN',
  },
  isSuperAdmin: true,
  permissions: {},
  teamScopeUserIds: [],
} as never;

function build(row: Row) {
  const tx = {
    clientService: {
      findFirst: jest.fn(() => Promise.resolve(row)),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    serviceCycle: {
      updateMany: jest.fn(() => Promise.resolve({ count: 2 })),
      findFirst: jest.fn(() => Promise.resolve(null)),
      findMany: jest.fn(() => Promise.resolve([])),
      count: jest.fn(() => Promise.resolve(0)),
      aggregate: jest.fn(() => Promise.resolve({ _max: { sequence: 3 } })),
      createMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    $queryRaw: jest.fn(() => Promise.resolve([])),
  };
  const prisma = {
    $transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
    clientService: { findFirst: jest.fn(() => Promise.resolve(row)) },
    serviceCycle: { groupBy: jest.fn(() => Promise.resolve([])) },
    $queryRaw: jest.fn(() => Promise.resolve([])),
  };
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const users = { lockAssignee: jest.fn(() => Promise.resolve()) };
  const accounts = {
    resolveHistoryNames: jest.fn(() => Promise.resolve(new Map())),
  };
  const clientServices = {
    removeUntouchedWithin: jest.fn(() => Promise.resolve(3)),
    generateFor: jest.fn(() => Promise.resolve(0)),
  };
  const manage = new ClientServiceManageService(
    prisma as never,
    audit as never,
    users as never,
    {} as never,
    accounts as never,
    {} as never,
    clientServices as never,
  );
  const version = `"${row.updatedAt.toISOString()}"`;
  return { manage, tx, audit, users, clientServices, version };
}

describe('ending a client service', () => {
  it('removes only untouched work after the end date and keeps the rest', async () => {
    const h = build(service());
    await h.manage.end(user, 'cs1', { endDate: '2027-03-31' }, h.version);
    expect(h.clientServices.removeUntouchedWithin).toHaveBeenCalledWith(
      h.tx,
      'c1',
      'cs1',
      { after: '2027-03-31' },
    );
    expect(h.audit.record).toHaveBeenCalledWith(h.tx, user, [
      expect.objectContaining({
        action: 'clientservice.ended',
        after: { endDate: '2027-03-31', removedWork: 3 },
      }),
    ]);
  });

  it('removes the one planned piece of a one-time service', async () => {
    const h = build(service({ frequency: 'ONE_TIME' }));
    await h.manage.end(user, 'cs1', { endDate: '2027-03-31' }, h.version);
    expect(h.clientServices.removeUntouchedWithin).toHaveBeenCalledWith(
      h.tx,
      'c1',
      'cs1',
      'ALL',
    );
  });

  it('refuses an end date before the start and a stale version', async () => {
    const h = build(service());
    await expect(
      h.manage.end(user, 'cs1', { endDate: '2026-12-31' }, h.version),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      h.manage.end(
        user,
        'cs1',
        { endDate: '2027-03-31' },
        '"2020-01-01T00:00:00.000Z"',
      ),
    ).rejects.toMatchObject({ status: 412 });
    await expect(
      h.manage.end(user, 'cs1', { endDate: '2027-03-31' }, undefined),
    ).rejects.toMatchObject({ status: 428 });
  });

  it('will not end a service that waits for its first payment', async () => {
    const h = build(service({ status: 'WAITING' }));
    await expect(
      h.manage.end(user, 'cs1', { endDate: '2027-03-31' }, h.version),
    ).rejects.toMatchObject({ status: 409 });
  });
});

describe('changing how often', () => {
  it('counts work with a file as started (plan 24, Part B)', async () => {
    const h = build(service());
    h.tx.serviceCycle.findMany.mockResolvedValueOnce([
      { periodStart: day('2027-01-01'), periodEnd: day('2027-01-31') },
    ] as never);
    await expect(
      h.manage.update(
        user,
        'cs1',
        { frequency: 'YEARLY', applyFrom: '2027-01-15' },
        h.version,
      ),
    ).rejects.toMatchObject({ status: 409 });
    const where = (
      h.tx.serviceCycle.findMany.mock.calls[0] as unknown as [
        { where: { OR: unknown[] } },
      ]
    )[0].where;
    expect(where.OR).toContainEqual({ attachments: { some: {} } });
  });

  it('refuses a start date on or before started work', async () => {
    const h = build(service());
    h.tx.serviceCycle.findMany.mockResolvedValueOnce([
      { periodStart: day('2026-12-01'), periodEnd: day('2027-02-28') },
    ] as never);
    // Inside the started quarter, though after its first day.
    await expect(
      h.manage.update(
        user,
        'cs1',
        { frequency: 'YEARLY', applyFrom: '2027-01-01' },
        h.version,
      ),
    ).rejects.toMatchObject({ status: 409 });
    h.tx.serviceCycle.findMany.mockResolvedValueOnce([
      { periodStart: day('2026-12-01'), periodEnd: day('2027-02-28') },
    ] as never);
    await expect(
      h.manage.update(
        user,
        'cs1',
        { frequency: 'YEARLY', applyFrom: '2027-02-28' },
        h.version,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(h.clientServices.removeUntouchedWithin).not.toHaveBeenCalled();
  });

  it('allows the day after the started period ends', async () => {
    const h = build(service());
    h.tx.serviceCycle.findMany.mockResolvedValueOnce([
      { periodStart: day('2026-12-01'), periodEnd: day('2027-02-28') },
    ] as never);
    await h.manage.update(
      user,
      'cs1',
      { frequency: 'YEARLY', applyFrom: '2027-03-01' },
      h.version,
    );
    expect(h.clientServices.removeUntouchedWithin).toHaveBeenCalled();
  });

  it('makes the old periods before the new start so there is no gap', async () => {
    const h = build(service());
    await h.manage.update(
      user,
      'cs1',
      { frequency: 'YEARLY', applyFrom: '2027-06-15' },
      h.version,
    );
    const call = h.tx.serviceCycle.createMany.mock.calls[0] as unknown as [
      { data: { periodStart: Date; sequence: number }[] },
    ];
    // April and May end before 15 June; June contains it and is not made.
    expect(call[0].data.map((work) => work.periodStart)).toEqual([
      day('2027-04-01'),
      day('2027-05-01'),
    ]);
    expect(call[0].data.map((work) => work.sequence)).toEqual([4, 5]);
  });

  it('refuses a start date more than 12 months away', async () => {
    const h = build(service());
    await expect(
      h.manage.update(
        user,
        'cs1',
        { frequency: 'YEARLY', applyFrom: '2099-01-01' },
        h.version,
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('replaces untouched work from the chosen date', async () => {
    const h = build(service());
    await h.manage.update(
      user,
      'cs1',
      { frequency: 'ONE_TIME', applyFrom: '2027-05-01' },
      h.version,
    );
    expect(h.clientServices.removeUntouchedWithin).toHaveBeenCalledWith(
      h.tx,
      'c1',
      'cs1',
      { reaching: '2027-05-01' },
    );
    expect(h.clientServices.generateFor).toHaveBeenCalledWith('cs1');
  });

  it('needs applyFrom with a new frequency and refuses it alone', async () => {
    const h = build(service());
    await expect(
      h.manage.update(user, 'cs1', { frequency: 'ONE_TIME' }, h.version),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      h.manage.update(user, 'cs1', { applyFrom: '2027-05-01' }, h.version),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      h.manage.update(user, 'cs1', { dueMonthsAfter: 3 }, h.version),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('reassigning', () => {
  it('moves open work too when asked', async () => {
    const h = build(service());
    await h.manage.assign(
      user,
      'cs1',
      { assigneeId: 'u2', moveOpenWork: true },
      h.version,
    );
    expect(h.tx.serviceCycle.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { assigneeId: 'u2' } }),
    );
    expect(h.audit.record).toHaveBeenCalledWith(h.tx, user, [
      expect.objectContaining({
        action: 'clientservice.assigned',
        after: { assigneeId: 'u2', movedWork: 2 },
      }),
    ]);
  });

  it('leaves open work with its holders when not asked', async () => {
    const h = build(service());
    await h.manage.assign(
      user,
      'cs1',
      { assigneeId: 'u2', moveOpenWork: false },
      h.version,
    );
    expect(h.tx.serviceCycle.updateMany).not.toHaveBeenCalled();
  });

  it('starts work after the commit for a service that had no one', async () => {
    const h = build(service({ assigneeId: null, assignee: null }));
    await h.manage.assign(
      user,
      'cs1',
      { assigneeId: 'u2', moveOpenWork: true },
      h.version,
    );
    expect(h.clientServices.generateFor).toHaveBeenCalledWith('cs1');
  });
});

describe('resuming', () => {
  it('never fills the gap: continues in the period that holds the date', async () => {
    const h = build(service({ status: 'PAUSED' }));
    await h.manage.resume(
      user,
      'cs1',
      { continueFrom: '2027-07-20' },
      h.version,
    );
    expect(h.tx.clientService.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'ACTIVE',
          nextPeriodStart: day('2027-07-01'),
        }) as unknown,
      }),
    );
  });

  it("refuses a date after a paused service's end date", async () => {
    const h = build(service({ status: 'PAUSED', endDate: day('2027-09-30') }));
    await expect(
      h.manage.resume(user, 'cs1', { continueFrom: '2027-10-05' }, h.version),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('refuses a date before the last planned work', async () => {
    const h = build(service({ status: 'PAUSED' }));
    await expect(
      h.manage.resume(user, 'cs1', { continueFrom: '2027-02-01' }, h.version),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('is only for paused or ended recurring services', async () => {
    const h = build(service());
    await expect(
      h.manage.resume(user, 'cs1', { continueFrom: '2027-07-01' }, h.version),
    ).rejects.toMatchObject({ status: 409 });
  });
});
