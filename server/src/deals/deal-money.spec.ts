import {
  MSG_CURRENCY_INACTIVE,
  MSG_NO_DECIMALS,
  resolveCreateMoney,
  resolveCreateVat,
  resolveUpdateMoney,
  resolveUpdateVat,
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

describe('deal VAT split', () => {
  const rate = '5.00';
  const stored = {
    vatMode: 'ADDED' as const,
    vatRate: '5.00',
    netAmount: '1000.00',
    vatAmount: '50.00',
  };
  const money = (
    amount: string | null,
    flags: { amountChanged?: boolean; currencyChanged?: boolean } = {},
  ): Parameters<typeof resolveUpdateVat>[1] => ({
    amount,
    currency: 'AED',
    amountChanged: flags.amountChanged ?? false,
    currencyChanged: flags.currencyChanged ?? false,
  });

  it('creates ADDED by default and splits a set amount', () => {
    expect(
      resolveCreateVat({ currency: 'AED', amount: '500.00' }, undefined, rate),
    ).toEqual({
      vatMode: 'ADDED',
      vatRate: '5.00',
      netAmount: '500.00',
      vatAmount: '25.00',
    });
  });

  it('creates INCLUDED with the parts adding up', () => {
    expect(
      resolveCreateVat({ currency: 'AED', amount: '500.00' }, 'INCLUDED', rate),
    ).toEqual({
      vatMode: 'INCLUDED',
      vatRate: '5.00',
      netAmount: '476.19',
      vatAmount: '23.81',
    });
  });

  it('stores no split without an amount', () => {
    expect(
      resolveCreateVat({ currency: 'AED', amount: null }, 'INCLUDED', rate),
    ).toEqual({
      vatMode: 'INCLUDED',
      vatRate: null,
      netAmount: null,
      vatAmount: null,
    });
  });

  it('recomputes when the amount changes, at the current rate', () => {
    const result = resolveUpdateVat(
      stored,
      money('2000.00', { amountChanged: true }),
      undefined,
      '10.00',
    );
    expect(result).toMatchObject({
      vatRate: '10.00',
      netAmount: '2000.00',
      vatAmount: '200.00',
      splitChanged: true,
    });
  });

  it('recomputes when only the VAT option changes', () => {
    const result = resolveUpdateVat(stored, money('1000.00'), 'INCLUDED', rate);
    expect(result).toMatchObject({
      vatMode: 'INCLUDED',
      netAmount: '952.38',
      vatAmount: '47.62',
      vatModeChanged: true,
      splitChanged: true,
    });
  });

  it('recomputes when only the currency changes', () => {
    const result = resolveUpdateVat(
      stored,
      money('1000.00', { currencyChanged: true }),
      undefined,
      rate,
    );
    expect(result.splitChanged).toBe(true);
  });

  it('keeps the stored split when nothing relevant changes, even if the rate moved', () => {
    const result = resolveUpdateVat(
      stored,
      money('1000.00'),
      undefined,
      '9.00',
    );
    expect(result).toMatchObject({
      ...stored,
      splitChanged: false,
      vatModeChanged: false,
    });
  });

  it('clears the split when the amount is cleared', () => {
    const result = resolveUpdateVat(
      stored,
      money(null, { amountChanged: true }),
      undefined,
      rate,
    );
    expect(result).toMatchObject({
      vatRate: null,
      netAmount: null,
      vatAmount: null,
      splitChanged: true,
    });
  });

  it('stores the option alone when there is no amount', () => {
    const none = {
      vatMode: 'ADDED' as const,
      vatRate: null,
      netAmount: null,
      vatAmount: null,
    };
    const result = resolveUpdateVat(none, money(null), 'INCLUDED', rate);
    expect(result).toMatchObject({
      vatMode: 'INCLUDED',
      vatRate: null,
      vatModeChanged: true,
      splitChanged: false,
    });
  });
});
