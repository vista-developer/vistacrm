import { ClientServicesService } from './client-services.service';

const day = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

function build() {
  const tx = {
    clientService: {
      findMany: jest.fn(() => Promise.resolve([] as unknown[])),
      createMany: jest.fn(() => Promise.resolve({ count: 1 })),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
      deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
    },
  };
  const service = new ClientServicesService(
    { register: jest.fn() } as never,
    {} as never,
  );
  return { tx, service };
}

describe('removeUntouchedWithin', () => {
  it('leaves out work that has a file (plan 24, Part B)', async () => {
    const { service } = build();
    const queryRaw = jest.fn().mockResolvedValue([] as { id: string }[]);
    const tx = { $queryRaw: queryRaw, serviceCycle: { deleteMany: jest.fn() } };
    await service.removeUntouchedWithin(tx as never, 'c1', 'cs1', 'ALL');
    const [strings, ...values] = (queryRaw.mock.calls[0] ?? []) as [
      readonly string[],
      ...unknown[],
    ];
    const text = [
      ...strings,
      ...values.flatMap((value) =>
        typeof value === 'object' && value !== null && 'strings' in value
          ? (value as { strings: string[] }).strings
          : [],
      ),
    ].join(' ');
    expect(text).toContain('"Attachment"');
    expect(text).toContain('"serviceCycleId" = "ServiceCycle"."id"');
    expect(text).toContain('"DocumentRequest"');
    expect(tx.serviceCycle.deleteMany).not.toHaveBeenCalled();
  });
});

describe('startWithin', () => {
  it('turns only the waiting services of the engagement active', async () => {
    const { tx, service } = build();
    await expect(service.startWithin(tx as never, 'c1', 'e1')).resolves.toBe(1);
    expect(tx.clientService.updateMany).toHaveBeenCalledWith({
      where: { companyId: 'c1', engagementId: 'e1', status: 'WAITING' },
      data: { status: 'ACTIVE' },
    });
  });
});

describe('replaceWithin', () => {
  const input = {
    companyId: 'c1',
    engagementId: 'e1',
    accountId: 'a1',
    startDate: '2027-01-15',
    endDate: null,
  };

  it('adds services with the first day of the month, or the start date for one-time work', async () => {
    const { tx, service } = build();
    await service.replaceWithin(tx as never, {
      ...input,
      services: [
        { serviceId: 's1', frequency: 'MONTHLY', assigneeId: 'u1' },
        { serviceId: 's2', frequency: 'ONE_TIME', assigneeId: null },
      ],
    });
    const data = (
      tx.clientService.createMany.mock.calls[0] as unknown as [
        {
          data: { serviceId: string; startDate: Date; nextPeriodStart: Date }[];
        },
      ]
    )[0].data;
    expect(data[0]).toMatchObject({
      serviceId: 's1',
      startDate: day('2027-01-01'),
      nextPeriodStart: day('2027-01-01'),
    });
    expect(data[1]).toMatchObject({
      serviceId: 's2',
      startDate: day('2027-01-15'),
      nextPeriodStart: day('2027-01-15'),
    });
  });

  it('writes nothing for a service that stays unchanged', async () => {
    const { tx, service } = build();
    tx.clientService.findMany.mockResolvedValueOnce([
      {
        id: 'cs1',
        serviceId: 's1',
        frequency: 'MONTHLY',
        assigneeId: 'u1',
        startDate: day('2027-01-01'),
      },
    ]);
    await service.replaceWithin(tx as never, {
      ...input,
      services: [{ serviceId: 's1', frequency: 'MONTHLY', assigneeId: 'u1' }],
    });
    expect(tx.clientService.updateMany).not.toHaveBeenCalled();
    expect(tx.clientService.createMany).not.toHaveBeenCalled();
  });
});

describe('moveDatesWithin', () => {
  it('works out the first period again for each kind of service', async () => {
    const { tx, service } = build();
    await service.moveDatesWithin(tx as never, 'c1', 'e1', {
      startDate: '2027-02-20',
      endDate: null,
    });
    const calls = tx.clientService.updateMany.mock.calls as unknown as [
      { data: { startDate: Date } },
    ][];
    expect(calls.map((call) => call[0].data.startDate)).toEqual([
      day('2027-02-20'),
      day('2027-02-01'),
    ]);
  });
});

describe('pauseAllWithin and endAllWithin', () => {
  it('pauses only active recurring services', async () => {
    const { tx, service } = build();
    await service.pauseAllWithin(tx as never, 'c1', 'e1');
    expect(tx.clientService.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          companyId: 'c1',
          engagementId: 'e1',
          status: 'ACTIVE',
          frequency: { not: 'ONE_TIME' },
        },
      }),
    );
  });
});

describe('endAllWithin', () => {
  it('locks the service rows first and removes all untouched work of one-time services', async () => {
    const { tx, service } = build();
    const order: string[] = [];
    const raw = jest.fn(() => {
      order.push('lock');
      return Promise.resolve([{ id: 'cs1' }, { id: 'cs2' }]);
    });
    (tx as unknown as { $queryRaw: typeof raw }).$queryRaw = raw;
    tx.clientService.findMany.mockResolvedValueOnce([
      { id: 'cs1', frequency: 'MONTHLY' },
      { id: 'cs2', frequency: 'ONE_TIME' },
    ]);
    const remove = jest
      .spyOn(service, 'removeUntouchedWithin')
      .mockImplementation(() => {
        order.push('remove');
        return Promise.resolve(0);
      });
    await service.endAllWithin(
      tx as never,
      'c1',
      'e1',
      '2027-03-31',
      '2027-02-01',
    );
    expect(order).toEqual(['lock', 'remove', 'remove']);
    expect(remove).toHaveBeenNthCalledWith(1, tx, 'c1', 'cs1', {
      after: '2027-03-31',
    });
    expect(remove).toHaveBeenNthCalledWith(2, tx, 'c1', 'cs2', 'ALL');
  });
});
