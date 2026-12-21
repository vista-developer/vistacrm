import { Prisma } from '../generated/prisma/client';
import {
  canPayOnline,
  fromMinorUnits,
  isPayableCurrency,
  toMinorUnits,
} from './minor-units';

const D = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

describe('toMinorUnits', () => {
  it('converts whole numbers of fils and cents', () => {
    expect(toMinorUnits(D('2.00'), 'AED')).toBe(200);
    expect(toMinorUnits(D('0.01'), 'AED')).toBe(1);
    expect(toMinorUnits(D('12500.50'), 'AED')).toBe(1250050);
    expect(toMinorUnits(D('2100'), 'USD')).toBe(210000);
  });

  it('handles a large total without rounding', () => {
    expect(toMinorUnits(D('999999.99'), 'AED')).toBe(99999999);
    expect(toMinorUnits(D('123456789012.34'), 'USD')).toBe(12345678901234);
  });

  it('refuses a fraction of a minor unit, zero and negatives', () => {
    expect(toMinorUnits(D('2.005'), 'AED')).toBeNull();
    expect(toMinorUnits(D('0'), 'AED')).toBeNull();
    expect(toMinorUnits(D('-5.00'), 'AED')).toBeNull();
  });

  it('refuses a number too large to hold exactly', () => {
    expect(toMinorUnits(D('99999999999999999.00'), 'AED')).toBeNull();
  });

  it('refuses currencies that cannot be paid online', () => {
    expect(toMinorUnits(D('10.00'), 'EUR')).toBeNull();
    expect(toMinorUnits(D('10'), 'JPY')).toBeNull();
    expect(toMinorUnits(D('10.00'), 'XXX')).toBeNull();
    expect(isPayableCurrency('AED')).toBe(true);
    expect(isPayableCurrency('EUR')).toBe(false);
  });
});

describe('fromMinorUnits', () => {
  it('is the inverse of toMinorUnits', () => {
    expect(fromMinorUnits(1250050, 'AED').toFixed(2)).toBe('12500.50');
    expect(fromMinorUnits(1, 'USD').toFixed(2)).toBe('0.01');
  });
});

describe('canPayOnline', () => {
  it('needs a listed currency, the minimum and the gateway limit', () => {
    expect(canPayOnline(D('2.00'), 'AED')).toBe(true);
    expect(canPayOnline(D('1.99'), 'AED')).toBe(false);
    expect(canPayOnline(D('0.99'), 'USD')).toBe(false);
    expect(canPayOnline(D('1.00'), 'USD')).toBe(true);
    expect(canPayOnline(D('999999.99'), 'AED')).toBe(true);
    expect(canPayOnline(D('1000000.00'), 'AED')).toBe(false);
    expect(canPayOnline(D('100.00'), 'EUR')).toBe(false);
  });
});
