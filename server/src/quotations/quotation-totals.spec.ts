import { lineTotals, quotationTotals } from './quotation-totals';

describe('lineTotals', () => {
  it('adds VAT on an ADDED line', () => {
    expect(
      lineTotals(
        { quantity: '1', unitPrice: '500', vatMode: 'ADDED' },
        '5.00',
        'AED',
      ),
    ).toMatchObject({ net: '500.00', vat: '25.00', total: '525.00' });
  });

  it('takes VAT out of an INCLUDED line', () => {
    expect(
      lineTotals(
        { quantity: '1', unitPrice: '500', vatMode: 'INCLUDED' },
        '5.00',
        'AED',
      ),
    ).toMatchObject({ net: '476.19', vat: '23.81', total: '500.00' });
  });

  it('rounds quantity x price half up before the discount', () => {
    // 2.5 x 199.99 = 499.975 -> 499.98
    const result = lineTotals(
      {
        quantity: '2.5',
        unitPrice: '199.99',
        vatMode: 'ADDED',
        discount: '0.98',
      },
      '5.00',
      'AED',
    );
    expect(result.gross).toBe('499.98');
    expect(result.net).toBe('499.00');
  });

  it('gives zeros when the discount equals the line', () => {
    expect(
      lineTotals(
        { quantity: '3', unitPrice: '250', vatMode: 'ADDED', discount: '750' },
        '5.00',
        'AED',
      ),
    ).toMatchObject({ net: '0.00', vat: '0.00', total: '0.00' });
  });

  it('refuses a discount larger than the line', () => {
    expect(() =>
      lineTotals(
        { quantity: '1', unitPrice: '10', vatMode: 'ADDED', discount: '10.01' },
        '5.00',
        'AED',
      ),
    ).toThrow('The discount is larger than the line');
  });

  it('has no decimals in JPY and refuses typed decimals', () => {
    expect(
      lineTotals(
        { quantity: '1', unitPrice: '1000', vatMode: 'ADDED' },
        '5.00',
        'JPY',
      ),
    ).toMatchObject({ net: '1000', vat: '50', total: '1050' });
    expect(() =>
      lineTotals(
        { quantity: '1', unitPrice: '10.50', vatMode: 'ADDED' },
        '5.00',
        'JPY',
      ),
    ).toThrow('This currency has no decimals');
  });

  it('works with a rate of 0', () => {
    expect(
      lineTotals(
        { quantity: '1', unitPrice: '100', vatMode: 'INCLUDED' },
        '0.00',
        'AED',
      ),
    ).toMatchObject({ net: '100.00', vat: '0.00', total: '100.00' });
  });

  it('refuses a line that overflows 12 integer digits', () => {
    expect(() =>
      lineTotals(
        { quantity: '99999999', unitPrice: '999999999999', vatMode: 'ADDED' },
        '5.00',
        'AED',
      ),
    ).toThrow('This line is too large');
  });
});

describe('quotationTotals', () => {
  it('sums nets and VATs of mixed modes; total is subtotal + VAT', () => {
    const result = quotationTotals(
      [
        { quantity: '1', unitPrice: '500', vatMode: 'ADDED' },
        { quantity: '1', unitPrice: '500', vatMode: 'INCLUDED' },
      ],
      '5.00',
      'AED',
    );
    expect(result.subtotal).toBe('976.19');
    expect(result.vatAmount).toBe('48.81');
    expect(result.total).toBe('1025.00');
    expect(result.lines).toHaveLength(2);
  });

  it('keeps every digit over 50 large lines', () => {
    const lines = Array.from({ length: 50 }, () => ({
      quantity: '1',
      unitPrice: '9999999.99',
      vatMode: 'ADDED' as const,
    }));
    const result = quotationTotals(lines, '5.00', 'AED');
    expect(result.subtotal).toBe('499999999.50');
    expect(result.vatAmount).toBe('25000000.00');
    expect(result.total).toBe('524999999.50');
  });

  it('reports the discount total as typed', () => {
    const result = quotationTotals(
      [
        { quantity: '1', unitPrice: '100', vatMode: 'ADDED', discount: '10' },
        { quantity: '2', unitPrice: '50', vatMode: 'ADDED', discount: '5.5' },
      ],
      '5.00',
      'AED',
    );
    expect(result.discountTotal).toBe('15.50');
  });
});
