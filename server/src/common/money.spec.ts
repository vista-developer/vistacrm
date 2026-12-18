import { MSG_NO_DECIMALS, assertAmountFits, normalizeAmount } from './money';

describe('normalizeAmount', () => {
  it('pads to two decimals and drops leading zeros', () => {
    expect(normalizeAmount('0')).toBe('0.00');
    expect(normalizeAmount('007')).toBe('7.00');
    expect(normalizeAmount('1.5')).toBe('1.50');
    expect(normalizeAmount('1.25')).toBe('1.25');
    expect(normalizeAmount('1500')).toBe('1500.00');
  });
});

describe('assertAmountFits', () => {
  it('refuses decimals in a currency without decimals, on the named field', () => {
    expect(() => assertAmountFits('12.50', 'JPY', 'prices')).toThrow();
    try {
      assertAmountFits('12.50', 'JPY', 'prices');
    } catch (error) {
      expect(
        (error as { getResponse: () => unknown }).getResponse(),
      ).toMatchObject({ fieldErrors: { prices: [MSG_NO_DECIMALS] } });
    }
  });

  it('allows whole amounts, null and normal currencies', () => {
    expect(() => assertAmountFits('12.00', 'JPY')).not.toThrow();
    expect(() => assertAmountFits(null, 'JPY')).not.toThrow();
    expect(() => assertAmountFits('12.50', 'AED')).not.toThrow();
  });
});
