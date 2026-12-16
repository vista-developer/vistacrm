import {
  MSG_CURRENCY_INACTIVE,
  MSG_NO_DECIMALS,
  normalizeAmount,
  resolveCreateMoney,
  resolveUpdateMoney,
} from './deal-money';

const options = { default: 'AED', active: ['AED', 'USD', 'JPY'] };

function refusal(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return (error as { getResponse: () => unknown }).getResponse();
  }
  throw new Error('Expected a refusal');
}

describe('deal money on create', () => {
  it('fills in the default currency and keeps two decimals', () => {
    expect(resolveCreateMoney({ amount: '12500.5' }, options)).toEqual({
      currency: 'AED',
      amount: '12500.50',
    });
    expect(resolveCreateMoney({}, options)).toEqual({
      currency: 'AED',
      amount: null,
    });
  });

  it('refuses a currency that is not active', () => {
    expect(
      refusal(() => resolveCreateMoney({ currency: 'EUR' }, options)),
    ).toEqual({
      message: MSG_CURRENCY_INACTIVE,
      fieldErrors: { currency: [MSG_CURRENCY_INACTIVE] },
    });
  });

  it('refuses decimals in a currency without them, and accepts whole amounts', () => {
    expect(
      refusal(() =>
        resolveCreateMoney({ currency: 'JPY', amount: '12.50' }, options),
      ),
    ).toEqual({
      message: MSG_NO_DECIMALS,
      fieldErrors: { amount: [MSG_NO_DECIMALS] },
    });
    expect(
      resolveCreateMoney({ currency: 'JPY', amount: '1200' }, options),
    ).toEqual({ currency: 'JPY', amount: '1200.00' });
  });
});

describe('deal money on update', () => {
  const stored = { currency: 'EUR', amount: '100.00' };

  it('accepts an unchanged currency that was turned off', () => {
    expect(resolveUpdateMoney(stored, { amount: '250' }, options)).toEqual({
      currency: 'EUR',
      amount: '250.00',
      currencyChanged: false,
      amountChanged: true,
    });
    expect(
      resolveUpdateMoney(stored, { currency: 'EUR' }, options),
    ).toMatchObject({ currencyChanged: false, amountChanged: false });
  });

  it('refuses a newly chosen currency that is not active, and accepts an active one', () => {
    expect(
      refusal(() =>
        resolveUpdateMoney(
          { currency: 'AED', amount: null },
          { currency: 'EUR' },
          options,
        ),
      ),
    ).toMatchObject({ fieldErrors: { currency: [MSG_CURRENCY_INACTIVE] } });
    expect(
      resolveUpdateMoney(stored, { currency: 'USD' }, options),
    ).toMatchObject({ currency: 'USD', currencyChanged: true });
  });

  it('never recalculates the amount when the currency changes', () => {
    expect(
      resolveUpdateMoney(stored, { currency: 'USD' }, options).amount,
    ).toBe('100.00');
  });

  it('checks decimals on the resulting pair when either side changes', () => {
    expect(
      refusal(() =>
        resolveUpdateMoney(
          { currency: 'AED', amount: '12.50' },
          { currency: 'JPY' },
          options,
        ),
      ),
    ).toMatchObject({ fieldErrors: { amount: [MSG_NO_DECIMALS] } });
    expect(
      refusal(() =>
        resolveUpdateMoney(
          { currency: 'JPY', amount: '100.00' },
          { amount: '12.50' },
          options,
        ),
      ),
    ).toMatchObject({ fieldErrors: { amount: [MSG_NO_DECIMALS] } });
    // Whole amount stored with two zeros moves to a currency without decimals.
    expect(
      resolveUpdateMoney(
        { currency: 'AED', amount: '12500.00' },
        { currency: 'JPY' },
        options,
      ),
    ).toMatchObject({ currency: 'JPY', amount: '12500.00' });
  });

  it('clears the amount with null', () => {
    expect(resolveUpdateMoney(stored, { amount: null }, options)).toMatchObject(
      {
        amount: null,
        amountChanged: true,
      },
    );
  });
});

describe('normalizeAmount', () => {
  it('pads to two decimals and drops leading zeros', () => {
    expect(normalizeAmount('0')).toBe('0.00');
    expect(normalizeAmount('007')).toBe('7.00');
    expect(normalizeAmount('1.5')).toBe('1.50');
    expect(normalizeAmount('1.25')).toBe('1.25');
  });
});
