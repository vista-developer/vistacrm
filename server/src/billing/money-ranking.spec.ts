import { Prisma } from '../generated/prisma/client';
import {
  rankClients,
  rankStaff,
  type DealFacts,
  type DealMoney,
} from './money-ranking';

const D = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

const deals = new Map<string, DealFacts>([
  [
    'd1',
    {
      account: { id: 'a1', name: 'Acme' },
      owner: { id: 'u1', name: 'Zed', active: true },
    },
  ],
  [
    'd2',
    {
      account: { id: 'a1', name: 'Acme' },
      owner: { id: 'u2', name: 'Amy', active: true },
    },
  ],
  [
    'd3',
    {
      account: { id: 'a2', name: 'Beta' },
      owner: { id: 'u1', name: 'Zed', active: true },
    },
  ],
]);

function money(
  dealId: string,
  currency: string,
  amount: string,
  payments = 1,
): DealMoney {
  return { dealId, currency, amount: D(amount), payments };
}

describe('rankClients', () => {
  it('folds deals into their client, per currency, most money first', () => {
    const [aed] = rankClients(
      [
        money('d1', 'AED', '100.00'),
        money('d2', 'AED', '50.50', 2),
        money('d3', 'AED', '120.00'),
      ],
      deals,
      'AED',
      10,
    );
    expect(aed?.currency).toBe('AED');
    expect(aed?.rows).toEqual([
      { account: { id: 'a1', name: 'Acme' }, amount: '150.50', payments: 3 },
      { account: { id: 'a2', name: 'Beta' }, amount: '120.00', payments: 1 },
    ]);
  });

  it('never adds across currencies, company currency first', () => {
    const ranked = rankClients(
      [money('d1', 'USD', '10.00'), money('d1', 'AED', '5.00')],
      deals,
      'AED',
      10,
    );
    expect(ranked.map((r) => [r.currency, r.rows[0]?.amount])).toEqual([
      ['AED', '5.00'],
      ['USD', '10.00'],
    ]);
  });

  it('caps the rows and breaks ties by name', () => {
    const ranked = rankClients(
      [money('d1', 'AED', '10.00'), money('d3', 'AED', '10.00')],
      deals,
      'AED',
      1,
    );
    expect(ranked[0]?.rows.map((r) => r.account.name)).toEqual(['Acme']);
  });

  it('skips a deal it knows nothing about', () => {
    expect(rankClients([money('zz', 'AED', '1.00')], deals, 'AED', 10)).toEqual(
      [],
    );
  });
});

describe('rankStaff', () => {
  it('ranks owners by this period and compares with the period before', () => {
    const [aed] = rankStaff(
      [money('d1', 'AED', '100.00'), money('d3', 'AED', '50.00')],
      [money('d1', 'AED', '100.00'), money('d2', 'AED', '999.00')],
      deals,
      'AED',
      10,
    );
    // Amy has money only in the previous period: not ranked.
    expect(aed?.rows).toEqual([
      {
        owner: { id: 'u1', name: 'Zed', active: true },
        amount: '150.00',
        previous: '100.00',
        changePercent: 50,
      },
    ]);
  });

  it('has changePercent null when the previous amount is 0, and rounds half up', () => {
    const [aed] = rankStaff(
      [money('d1', 'AED', '112.50'), money('d2', 'AED', '10.00')],
      [money('d1', 'AED', '100.00')],
      deals,
      'AED',
      10,
    );
    expect(aed?.rows[0]).toMatchObject({
      changePercent: 13,
      previous: '100.00',
    });
    expect(aed?.rows[1]).toMatchObject({
      previous: '0.00',
      changePercent: null,
    });
  });

  it('keeps currencies apart', () => {
    const ranked = rankStaff(
      [money('d1', 'USD', '5.00'), money('d1', 'AED', '1.00')],
      [money('d1', 'USD', '5.00')],
      deals,
      'USD',
      10,
    );
    expect(ranked.map((r) => r.currency)).toEqual(['USD', 'AED']);
    expect(ranked[1]?.rows[0]?.previous).toBe('0.00');
  });
});
