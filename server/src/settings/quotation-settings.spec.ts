/* eslint-disable @typescript-eslint/no-unused-vars */
import {
  copyOfQuotationSettings,
  DEFAULT_QUOTATION_SETTINGS,
  parseQuotationSettings,
} from './quotation-settings';

const valid = {
  prefix: 'QT',
  validityDays: 30,
  terms: null,
  emailSubject: 'Quotation {number}',
  emailMessage: 'Hello {name}',
};

describe('parseQuotationSettings', () => {
  it('accepts the defaults and a full valid value', () => {
    expect(parseQuotationSettings(DEFAULT_QUOTATION_SETTINGS)).toEqual(
      DEFAULT_QUOTATION_SETTINGS,
    );
    expect(
      parseQuotationSettings({ ...valid, terms: 'Pay in 14 days' }),
    ).toEqual({ ...valid, terms: 'Pay in 14 days' });
  });

  it('has the documented defaults', () => {
    expect(DEFAULT_QUOTATION_SETTINGS).toMatchObject({
      prefix: 'QT',
      validityDays: 30,
      terms: null,
    });
    const copy = copyOfQuotationSettings(DEFAULT_QUOTATION_SETTINGS);
    copy.prefix = 'XX';
    expect(DEFAULT_QUOTATION_SETTINGS.prefix).toBe('QT');
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['a string', 'x'],
    ['lower-case prefix', { ...valid, prefix: 'qt' }],
    ['empty prefix', { ...valid, prefix: '' }],
    ['11 character prefix', { ...valid, prefix: 'ABCDEFGHIJK' }],
    ['prefix with a dash', { ...valid, prefix: 'Q-T' }],
    ['zero validity', { ...valid, validityDays: 0 }],
    ['366 days', { ...valid, validityDays: 366 }],
    ['fractional validity', { ...valid, validityDays: 1.5 }],
    ['string validity', { ...valid, validityDays: '30' }],
    ['terms over 5000', { ...valid, terms: 'x'.repeat(5001) }],
    ['numeric terms', { ...valid, terms: 5 }],
    ['blank subject', { ...valid, emailSubject: '   ' }],
    ['subject over 200', { ...valid, emailSubject: 'x'.repeat(201) }],
    ['blank message', { ...valid, emailMessage: '' }],
    ['message over 5000', { ...valid, emailMessage: 'x'.repeat(5001) }],
  ])('refuses %s', (_name, value) => {
    expect(parseQuotationSettings(value)).toBeNull();
  });

  it('accepts the validity limits and a 10 character prefix', () => {
    expect(
      parseQuotationSettings({ ...valid, validityDays: 1 }),
    ).not.toBeNull();
    expect(
      parseQuotationSettings({ ...valid, validityDays: 365 }),
    ).not.toBeNull();
    expect(
      parseQuotationSettings({ ...valid, prefix: 'ABCDE12345' }),
    ).not.toBeNull();
  });

  it('refuses a value with no terms key at all (terms must be stored as null or text)', () => {
    const { terms: _terms, ...rest } = valid;
    expect(parseQuotationSettings(rest)).toBeNull();
  });
});
