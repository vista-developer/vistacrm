import { Prisma } from '../generated/prisma/client';
import { NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../common/types/auth-user';
import { DealsService } from './deals.service';
import {
  moneyLines,
  stageLines,
  type StageGroup,
  type StageMoney,
} from './pipeline-summary';

const D = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

function group(change: Partial<StageMoney>): StageMoney {
  return {
    probability: 50,
    currency: 'AED',
    billingInterval: 'ONE_TIME',
    net: D('1000.00'),
    priced: 1,
    ...change,
  };
}

describe('moneyLines', () => {
  it('weighs each stage by its chance', () => {
    expect(
      moneyLines([
        group({ probability: 10, net: D('1000.00') }),
        group({ probability: 75, net: D('2000.00'), priced: 2 }),
      ]),
    ).toEqual([
      {
        currency: 'AED',
        billingInterval: 'ONE_TIME',
        value: '3000.00',
        weighted: '1600.00',
        deals: 3,
      },
    ]);
  });

  it('adds the shares unrounded and rounds once per line', () => {
    const [two] = moneyLines([
      group({ probability: 50, net: D('10.01') }),
      group({ probability: 50, net: D('10.01') }),
    ]);
    // 5.005 + 5.005 = 10.010 -> 10.01 (rounding each share first would give 10.02)
    expect(two?.weighted).toBe('10.01');
    const [again] = moneyLines([
      group({ probability: 50, net: D('20.01') }),
      group({ probability: 10, net: D('0.05') }),
    ]);
    // 10.005 + 0.005 = 10.010 -> 10.01 (per-share rounding: 10.01 + 0.01 = 10.02)
    expect(again?.weighted).toBe('10.01');
  });

  it('rounds half up to the currency decimals', () => {
    const [line] = moneyLines([
      group({ probability: 33, net: D('100.05') }),
      group({ probability: 33, net: D('100.05') }),
    ]);
    // 33.0165 + 33.0165 = 66.033, rounded once
    expect(line?.weighted).toBe('66.03');
    const [half] = moneyLines([group({ probability: 50, net: D('0.05') })]);
    expect(half?.weighted).toBe('0.03');
  });

  it('uses no decimals for a currency without any', () => {
    const [line] = moneyLines([
      group({ currency: 'JPY', probability: 25, net: D('10002.00') }),
    ]);
    expect(line?.value).toBe('10002');
    expect(line?.weighted).toBe('2501');
  });

  it('never merges currencies or billing intervals', () => {
    const lines = moneyLines([
      group({ billingInterval: 'MONTHLY', net: D('3500.00') }),
      group({ billingInterval: 'ONE_TIME', net: D('12000.00') }),
      group({ currency: 'USD', net: D('50.00') }),
      group({ currency: 'AED', billingInterval: 'MONTHLY', net: D('500.00') }),
    ]);
    expect(
      lines.map((l) => [l.currency, l.billingInterval, l.value, l.deals]),
    ).toEqual([
      ['AED', 'ONE_TIME', '12000.00', 1],
      ['AED', 'MONTHLY', '4000.00', 2],
      ['USD', 'ONE_TIME', '50.00', 1],
    ]);
  });

  it('leaves out groups with no priced deal', () => {
    expect(
      moneyLines([group({ net: null, priced: 0 }), group({ priced: 0 })]),
    ).toEqual([]);
  });
});

describe('DealsService.pipelineSummary', () => {
  const user = {
    id: 'me',
    companyId: 'c1',
    company: { id: 'c1', name: 'Firm', timezone: 'Asia/Dubai' },
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: 'SUPER_ADMIN' },
    permissions: {},
    teamScopeUserIds: ['me'],
  } as unknown as AuthUser;

  const stages = [
    { id: 'new', type: 'OPEN', systemKey: null, probability: 10 },
    { id: 'pay', type: 'OPEN', systemKey: 'AWAITING_PAYMENT', probability: 90 },
    { id: 'won', type: 'WON', systemKey: null, probability: 100 },
    { id: 'lost', type: 'LOST', systemKey: null, probability: 0 },
  ];

  function build(
    groups: unknown[],
    pipeline: () => Promise<unknown> = () => Promise.resolve({ stages }),
  ): { service: DealsService; groupBy: jest.Mock } {
    const groupBy = jest.fn(() => Promise.resolve(groups));
    const service = new DealsService(
      { deal: { groupBy } } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { getDefault: pipeline } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    return { service, groupBy };
  }

  it('counts only open stages, Awaiting Payment included, and finds it by key', async () => {
    const { service, groupBy } = build([
      {
        stageId: 'new',
        currency: 'AED',
        billingInterval: 'ONE_TIME',
        _sum: { netAmount: D('1000.00') },
        _count: { _all: 3, netAmount: 2 },
      },
      {
        stageId: 'pay',
        currency: 'AED',
        billingInterval: 'MONTHLY',
        _sum: { netAmount: D('500.00') },
        _count: { _all: 1, netAmount: 1 },
      },
    ]);
    const result = await service.pipelineSummary(user, { ownerId: 'me' });
    expect(result.openStageIds).toEqual(['new', 'pay']);
    expect(result.awaitingPaymentStageId).toBe('pay');
    expect(result.openDeals).toBe(4);
    expect(result.awaitingPayment).toBe(1);
    expect(result.withoutAmount).toBe(1);
    expect(result.byCurrency).toEqual([
      {
        currency: 'AED',
        billingInterval: 'ONE_TIME',
        value: '1000.00',
        weighted: '100.00',
        deals: 2,
      },
      {
        currency: 'AED',
        billingInterval: 'MONTHLY',
        value: '500.00',
        weighted: '450.00',
        deals: 1,
      },
    ]);
    const call = (groupBy.mock.calls[0] as unknown[])[0] as {
      where: Record<string, unknown>;
    };
    expect(call.where).toMatchObject({
      companyId: 'c1',
      archivedAt: null,
      stageId: { in: ['new', 'pay'] },
      AND: [{ ownerId: 'me' }],
    });
  });

  it('narrows to an owner without replacing the scope', async () => {
    const team = {
      ...user,
      companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
      permissions: { DEALS: { view: true, scope: 'TEAM' } },
      teamScopeUserIds: ['me', 'mate'],
    } as unknown as AuthUser;
    const { service, groupBy } = build([]);
    await service.pipelineSummary(team, { ownerId: 'stranger' });
    const call = (groupBy.mock.calls[0] as unknown[])[0] as {
      where: Record<string, unknown>;
    };
    // The scope's own owner test is still there, and the narrowing is ANDed
    // beside it, so an owner outside the team matches nothing.
    expect(call.where.ownerId).toEqual({ in: ['me', 'mate'] });
    expect(call.where.AND).toEqual([{ ownerId: 'stranger' }]);
  });

  it('uses stages passed in and does not read the pipeline again', async () => {
    const getDefault = jest.fn(() => Promise.resolve({ stages }));
    const { service } = build([], getDefault);
    await service.pipelineSummary(user, { stages: [] });
    expect(getDefault).not.toHaveBeenCalled();
  });

  it('returns empty figures when the company has no pipeline', async () => {
    const { service, groupBy } = build([], () =>
      Promise.reject(new NotFoundException('Pipeline not found')),
    );
    const result = await service.pipelineSummary(user, {});
    expect(result.openDeals).toBe(0);
    expect(result.awaitingPaymentStageId).toBeNull();
    expect(groupBy).not.toHaveBeenCalled();
  });
});

describe('stageLines', () => {
  const open = [
    { id: 'new', name: 'New', probability: 10, systemKey: null },
    { id: 'quote', name: 'Quoted', probability: 50, systemKey: null },
    {
      id: 'pay',
      name: 'Awaiting payment',
      probability: 90,
      systemKey: 'AWAITING_PAYMENT',
    },
  ];

  function stageGroup(change: Partial<StageGroup>): StageGroup {
    return {
      stageId: 'new',
      deals: 1,
      probability: 10,
      currency: 'AED',
      billingInterval: 'ONE_TIME',
      net: D('1000.00'),
      priced: 1,
      ...change,
    };
  }

  it('lists every open stage in pipeline order, empty stages included', () => {
    const lines = stageLines(open, [
      stageGroup({ stageId: 'pay', probability: 90, deals: 2, priced: 2 }),
    ]);
    expect(lines.map((line) => line.stage.id)).toEqual(['new', 'quote', 'pay']);
    expect(lines[0]).toEqual({
      stage: {
        id: 'new',
        name: 'New',
        probability: 10,
        awaitingPayment: false,
      },
      deals: 0,
      withoutAmount: 0,
      byCurrency: [],
    });
    expect(lines[2]?.stage.awaitingPayment).toBe(true);
  });

  it('counts deals without an amount per stage and weighs each stage by its chance', () => {
    const [first, second] = stageLines(open, [
      stageGroup({ stageId: 'new', deals: 3, priced: 2, probability: 10 }),
      stageGroup({
        stageId: 'quote',
        deals: 1,
        priced: 1,
        probability: 50,
        net: D('200.00'),
      }),
    ]);
    expect(first?.deals).toBe(3);
    expect(first?.withoutAmount).toBe(1);
    expect(first?.byCurrency[0]?.weighted).toBe('100.00');
    expect(second?.byCurrency[0]?.weighted).toBe('100.00');
  });

  it('has stage values that add up to the totals line for each currency and interval', () => {
    const groups = [
      stageGroup({ stageId: 'new', net: D('1000.00') }),
      stageGroup({ stageId: 'quote', probability: 50, net: D('250.50') }),
      stageGroup({
        stageId: 'quote',
        probability: 50,
        billingInterval: 'MONTHLY',
        net: D('75.00'),
      }),
      stageGroup({
        stageId: 'pay',
        probability: 90,
        currency: 'USD',
        net: D('10.00'),
      }),
    ];
    const totals = moneyLines(groups);
    const lines = stageLines(open, groups);
    for (const total of totals) {
      const sum = lines
        .flatMap((line) => line.byCurrency)
        .filter(
          (line) =>
            line.currency === total.currency &&
            line.billingInterval === total.billingInterval,
        )
        .reduce((acc, line) => acc.plus(line.value), D('0'));
      expect(sum.toFixed(2)).toBe(total.value);
    }
    // Currencies and intervals stay in their own lines.
    expect(lines[2]?.byCurrency.map((line) => line.currency)).toEqual(['USD']);
  });
});
