import { Prisma } from '../generated/prisma/client';
import { splitVat } from './vat';

describe('splitVat', () => {
  it('adds VAT on top of an ADDED amount', () => {
    expect(splitVat('500.00', 'ADDED', '5.00', 'AED')).toEqual({
      net: '500.00',
      vat: '25.00',
      total: '525.00',
    });
  });

  it('takes VAT out of an INCLUDED amount', () => {
    expect(splitVat('500.00', 'INCLUDED', '5.00', 'AED')).toEqual({
      net: '476.19',
      vat: '23.81',
      total: '500.00',
    });
  });

  it('rounds half up at the boundary', () => {
    expect(splitVat('0.10', 'ADDED', '5.00', 'AED').vat).toBe('0.01');
    expect(splitVat('0.30', 'INCLUDED', '5.00', 'AED')).toEqual({
      net: '0.29',
      vat: '0.01',
      total: '0.30',
    });
  });

  it('INCLUDED parts always add up to the typed figure', () => {
    for (const amount of ['0.01', '1.99', '99.99', '1234.56', '4200.00']) {
      const { net, vat, total } = splitVat(amount, 'INCLUDED', '5.00', 'AED');
      expect(total).toBe(Number(amount).toFixed(2));
      expect(new Prisma.Decimal(net).plus(vat).toFixed(2)).toBe(total);
    }
  });

  it('gives no VAT at rate 0', () => {
    expect(splitVat('100.00', 'ADDED', '0', 'AED').vat).toBe('0.00');
    expect(splitVat('100.00', 'INCLUDED', '0.00', 'AED')).toEqual({
      net: '100.00',
      vat: '0.00',
      total: '100.00',
    });
  });

  it('uses whole amounts in a currency without decimals', () => {
    expect(splitVat('1000', 'INCLUDED', '5.00', 'JPY')).toEqual({
      net: '952',
      vat: '48',
      total: '1000',
    });
  });

  it('keeps every digit of a large amount', () => {
    expect(splitVat('12345678901.99', 'ADDED', '5.00', 'AED')).toEqual({
      net: '12345678901.99',
      vat: '617283945.10',
      total: '12962962847.09',
    });
  });
});
