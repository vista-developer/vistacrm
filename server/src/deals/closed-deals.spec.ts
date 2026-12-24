import { Prisma } from '../generated/prisma/client';
import { closedDeals, winRateOf, type ClosedGroup } from './closed-deals';

const D = (value: string): Prisma.Decimal => new Prisma.Decimal(value);
const stages = { wonStageId: 'won', lostStageId: 'lost' };
const owners = new Map([
  ['o1', { id: 'o1', name: 'Ann', active: true }],
  ['o2', { id: 'o2', name: 'Bob', active: true }],
]);

function group(over: Partial<ClosedGroup>): ClosedGroup {
  return {
    stageId: 'won',
    ownerId: 'o1',
    currency: 'AED',
    billingInterval: 'MONTHLY',
    lostReason: null,
    deals: 1,
    priced: 1,
    net: D('100.00'),
    ...over,
  };
}

describe('closedDeals', () => {
  it('splits won and lost by stage', () => {
    const result = closedDeals(
      [
        group({ deals: 2, priced: 2, net: D('300.00') }),
        group({ stageId: 'lost', lostReason: 'PRICE_TOO_HIGH', deals: 3 }),
        group({ stageId: 'open', deals: 9 }),
      ],
      stages,
      owners,
    );
    expect(result.won.deals).toBe(2);
    expect(result.lost.deals).toBe(3);
    expect(result.winRate).toBe(40);
  });

  it('keeps currencies and billing intervals apart, sorted', () => {
    const result = closedDeals(
      [
        group({
          currency: 'USD',
          billingInterval: 'ONE_TIME',
          net: D('10.00'),
        }),
        group({
          currency: 'AED',
          billingInterval: 'YEARLY',
          net: D('1200.00'),
        }),
        group({
          currency: 'AED',
          billingInterval: 'MONTHLY',
          net: D('100.00'),
        }),
        group({
          ownerId: 'o2',
          currency: 'AED',
          billingInterval: 'MONTHLY',
          net: D('50.50'),
        }),
      ],
      stages,
      owners,
    );
    expect(result.won.byCurrency).toEqual([
      {
        currency: 'AED',
        billingInterval: 'MONTHLY',
        value: '150.50',
        deals: 2,
      },
      {
        currency: 'AED',
        billingInterval: 'YEARLY',
        value: '1200.00',
        deals: 1,
      },
      {
        currency: 'USD',
        billingInterval: 'ONE_TIME',
        value: '10.00',
        deals: 1,
      },
    ]);
  });

  it('counts deals without an amount but gives them no value line', () => {
    const result = closedDeals(
      [
        group({ deals: 3, priced: 1, net: D('80.00') }),
        group({ currency: 'USD', deals: 2, priced: 0, net: null }),
      ],
      stages,
      owners,
    );
    expect(result.won.deals).toBe(5);
    expect(result.won.withoutAmount).toBe(4);
    expect(result.won.byCurrency).toEqual([
      { currency: 'AED', billingInterval: 'MONTHLY', value: '80.00', deals: 1 },
    ]);
  });

  it('adds exact decimals and rounds once per line to the currency places', () => {
    const result = closedDeals(
      [group({ net: D('0.10') }), group({ ownerId: 'o2', net: D('0.20') })],
      stages,
      owners,
    );
    expect(result.won.byCurrency[0]?.value).toBe('0.30');
  });

  it('rounds the win rate half up and is null with nothing closed', () => {
    expect(winRateOf(1, 2)).toBe(33);
    expect(winRateOf(2, 1)).toBe(67);
    expect(winRateOf(1, 7)).toBe(13);
    expect(winRateOf(1, 1)).toBe(50);
    expect(winRateOf(0, 3)).toBe(0);
    expect(winRateOf(0, 0)).toBeNull();
    expect(closedDeals([], stages, owners).winRate).toBeNull();
  });

  it('lists lost reasons most first, a missing reason last', () => {
    const result = closedDeals(
      [
        group({ stageId: 'lost', lostReason: null, deals: 5 }),
        group({ stageId: 'lost', lostReason: 'OTHER', deals: 2 }),
        group({ stageId: 'lost', lostReason: 'NO_RESPONSE', deals: 2 }),
        group({ stageId: 'lost', lostReason: 'PRICE_TOO_HIGH', deals: 7 }),
      ],
      stages,
      owners,
    );
    expect(result.lost.byReason).toEqual([
      { reason: 'PRICE_TOO_HIGH', deals: 7 },
      { reason: null, deals: 5 },
      { reason: 'NO_RESPONSE', deals: 2 },
      { reason: 'OTHER', deals: 2 },
    ]);
  });

  it('orders staff by won, then name, with their own value lines', () => {
    const result = closedDeals(
      [
        group({ ownerId: 'o2', deals: 2, priced: 2, net: D('20.00') }),
        group({ ownerId: 'o1', deals: 2, priced: 2, net: D('40.00') }),
        group({ ownerId: 'o2', stageId: 'lost', deals: 4 }),
        group({ ownerId: 'o3', deals: 9 }),
      ],
      stages,
      owners,
    );
    expect(
      result.byOwner.map((row) => [row.owner.name, row.won, row.lost]),
    ).toEqual([
      ['Ann', 2, 0],
      ['Bob', 2, 4],
    ]);
    expect(result.byOwner[0]?.wonByCurrency).toEqual([
      { currency: 'AED', billingInterval: 'MONTHLY', value: '40.00' },
    ]);
    // An owner with no known name is still counted in the totals.
    expect(result.won.deals).toBe(13);
  });
});
