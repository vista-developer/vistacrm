import {
  MSG_LINE_ARCHIVED,
  MSG_LINE_SERVICE_GONE,
  MSG_LINE_TWICE,
  MSG_NONE_INCLUDED,
  MSG_ONE_PRICE_PER_PERIOD,
  buildPrices,
  checkLines,
  diffPrices,
  hasPriceChanges,
  listNames,
  separatePrices,
  type StoredPrice,
} from './catalog-prices';
import { MSG_NO_DECIMALS } from '../common/money';

function refusal(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return (error as { getResponse: () => unknown }).getResponse();
  }
  throw new Error('Expected a refusal');
}

const monthly = (
  amount: string,
  vatMode: StoredPrice['vatMode'] = 'ADDED',
  currency = 'AED',
): StoredPrice => ({ interval: 'MONTHLY', currency, amount, vatMode });

describe('buildPrices', () => {
  it('normalises amounts, defaults to ADDED and orders by period', () => {
    expect(
      buildPrices(
        [
          { interval: 'YEARLY', amount: '12.5' },
          { interval: 'MONTHLY', amount: '1500', vatMode: 'INCLUDED' },
        ],
        'AED',
      ),
    ).toEqual([
      {
        interval: 'MONTHLY',
        currency: 'AED',
        amount: '1500.00',
        vatMode: 'INCLUDED',
      },
      {
        interval: 'YEARLY',
        currency: 'AED',
        amount: '12.50',
        vatMode: 'ADDED',
      },
    ]);
  });

  it('refuses two prices for one period', () => {
    expect(
      refusal(() =>
        buildPrices(
          [
            { interval: 'MONTHLY', amount: '1' },
            { interval: 'MONTHLY', amount: '2' },
          ],
          'AED',
        ),
      ),
    ).toMatchObject({ fieldErrors: { prices: [MSG_ONE_PRICE_PER_PERIOD] } });
  });

  it('refuses decimals in a currency without decimals', () => {
    expect(
      refusal(() =>
        buildPrices([{ interval: 'MONTHLY', amount: '10.50' }], 'JPY'),
      ),
    ).toMatchObject({ fieldErrors: { prices: [MSG_NO_DECIMALS] } });
    expect(
      buildPrices([{ interval: 'MONTHLY', amount: '10' }], 'JPY'),
    ).toHaveLength(1);
  });
});

describe('diffPrices', () => {
  const stored = [
    monthly('100.00'),
    { ...monthly('300.00'), interval: 'QUARTERLY' as const },
  ];

  it('writes nothing for an unchanged list', () => {
    expect(hasPriceChanges(diffPrices(stored, stored))).toBe(false);
  });

  it('inserts, updates and removes by period', () => {
    const wanted = [
      monthly('120.00'),
      { ...monthly('50.00'), interval: 'YEARLY' as const },
    ];
    const diff = diffPrices(stored, wanted);
    expect(diff.remove).toEqual(['QUARTERLY']);
    expect(diff.update).toEqual([monthly('120.00')]);
    expect(diff.insert).toEqual([{ ...monthly('50.00'), interval: 'YEARLY' }]);
  });

  it('treats a VAT option change alone as an update', () => {
    const diff = diffPrices(
      [monthly('100.00')],
      [monthly('100.00', 'INCLUDED')],
    );
    expect(diff.update).toHaveLength(1);
    expect(diff.insert).toHaveLength(0);
  });

  it('keeps amounts and VAT options when only the currency changes', () => {
    const moved = buildPrices(
      stored.map((price) => ({
        interval: price.interval,
        amount: price.amount,
        vatMode: price.vatMode,
      })),
      'USD',
    );
    const diff = diffPrices(stored, moved);
    expect(diff.update.map((price) => price.currency)).toEqual(['USD', 'USD']);
    expect(diff.update.map((price) => price.amount)).toEqual([
      '100.00',
      '300.00',
    ]);
  });
});

describe('separatePrices', () => {
  const line = (included: boolean, ...prices: StoredPrice[]) => ({
    included,
    prices,
  });

  it('sums nets with Decimal, no float drift', () => {
    const result = separatePrices(
      [line(true, monthly('0.10')), line(true, monthly('0.20'))],
      'AED',
      '5.00',
    );
    expect(result).toEqual([
      { interval: 'MONTHLY', currency: 'AED', net: '0.30' },
    ]);
  });

  it('sums nets of a mix of ADDED and INCLUDED prices', () => {
    const result = separatePrices(
      [
        line(true, monthly('525.00', 'INCLUDED')),
        line(true, monthly('500.00')),
      ],
      'AED',
      '5.00',
    );
    expect(result[0]?.net).toBe('1000.00');
  });

  it('leaves out a period when an included service has no price for it', () => {
    const result = separatePrices(
      [
        line(true, monthly('100.00'), {
          ...monthly('300.00'),
          interval: 'QUARTERLY',
        }),
        line(true, monthly('50.00')),
      ],
      'AED',
      '5.00',
    );
    expect(result.map((item) => item.interval)).toEqual(['MONTHLY']);
  });

  it('ignores not-included lines and other currencies', () => {
    expect(
      separatePrices(
        [line(true, monthly('100.00')), line(false, monthly('900.00'))],
        'AED',
        '5.00',
      )[0]?.net,
    ).toBe('100.00');
    expect(
      separatePrices(
        [line(true, monthly('100.00', 'ADDED', 'USD'))],
        'AED',
        '5.00',
      ),
    ).toEqual([]);
  });

  it('is empty when nothing is included', () => {
    expect(
      separatePrices([line(false, monthly('1.00'))], 'AED', '5.00'),
    ).toEqual([]);
  });
});

describe('checkLines', () => {
  const known = new Map([
    ['a', { archived: false }],
    ['b', { archived: true }],
  ]);
  const line = (serviceId: string, included = true) => ({
    serviceId,
    included,
    note: null,
  });

  it('accepts a valid list', () => {
    expect(() =>
      checkLines([line('a'), line('b', false)], known, new Set(['b'])),
    ).not.toThrow();
  });

  it('refuses a duplicate, none included, a missing and a newly added archived service', () => {
    expect(
      refusal(() => checkLines([line('a'), line('a')], known, new Set())),
    ).toMatchObject({
      fieldErrors: { services: [MSG_LINE_TWICE] },
    });
    expect(
      refusal(() => checkLines([line('a', false)], known, new Set())),
    ).toMatchObject({
      fieldErrors: { services: [MSG_NONE_INCLUDED] },
    });
    expect(
      refusal(() => checkLines([line('z')], known, new Set())),
    ).toMatchObject({
      fieldErrors: { services: [MSG_LINE_SERVICE_GONE] },
    });
    expect(
      refusal(() => checkLines([line('a'), line('b')], known, new Set())),
    ).toMatchObject({
      fieldErrors: { services: [MSG_LINE_ARCHIVED] },
    });
  });
});

describe('listNames', () => {
  it('lists up to three names, then counts the rest', () => {
    expect(listNames(['A'])).toBe('A');
    expect(listNames(['A', 'B'])).toBe('A and B');
    expect(listNames(['A', 'B', 'C'])).toBe('A, B and C');
    expect(listNames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more');
  });
});
