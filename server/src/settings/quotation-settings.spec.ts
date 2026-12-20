import {
  copyOfQuotationSettings,
  DEFAULT_QUOTATION_SETTINGS,
  legacyTermsOf,
  numberPatternProblem,
  parseQuotationSettings,
} from './quotation-settings';

const valid = {
  prefix: 'QT',
  numberPattern: '{PREFIX}/{YYYY}/{MM}/{SEQ}',
  sequenceDigits: 1,
  resetEvery: 'YEAR',
  validityDays: 30,
  emailSubject: 'Quotation {number}',
  emailMessage: 'Hello {name}',
};

describe('parseQuotationSettings', () => {
  it('accepts the defaults and a full valid value', () => {
    expect(parseQuotationSettings(DEFAULT_QUOTATION_SETTINGS)).toEqual(
      DEFAULT_QUOTATION_SETTINGS,
    );
    expect(parseQuotationSettings(valid)).toEqual(valid);
  });

  it('has the documented defaults', () => {
    expect(DEFAULT_QUOTATION_SETTINGS).toMatchObject({
      prefix: 'QT',
      numberPattern: '{PREFIX}-{YYYY}-{SEQ}',
      sequenceDigits: 4,
      resetEvery: 'YEAR',
      validityDays: 30,
    });
    const copy = copyOfQuotationSettings(DEFAULT_QUOTATION_SETTINGS);
    copy.prefix = 'XX';
    expect(DEFAULT_QUOTATION_SETTINGS.prefix).toBe('QT');
  });

  it('reads a value stored before 19a with the numbering defaults, dropping terms', () => {
    const old = {
      prefix: 'QT',
      validityDays: 30,
      terms: 'Pay in 14 days',
      emailSubject: 'Quotation {number}',
      emailMessage: 'Hello {name}',
    };
    expect(parseQuotationSettings(old)).toEqual({
      prefix: 'QT',
      numberPattern: '{PREFIX}-{YYYY}-{SEQ}',
      sequenceDigits: 4,
      resetEvery: 'YEAR',
      validityDays: 30,
      emailSubject: 'Quotation {number}',
      emailMessage: 'Hello {name}',
    });
    expect(legacyTermsOf(old)).toBe('Pay in 14 days');
    expect(legacyTermsOf(valid)).toBeNull();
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
    ['blank subject', { ...valid, emailSubject: '   ' }],
    ['subject over 200', { ...valid, emailSubject: 'x'.repeat(201) }],
    ['blank message', { ...valid, emailMessage: '' }],
    ['message over 5000', { ...valid, emailMessage: 'x'.repeat(5001) }],
    ['zero digits', { ...valid, sequenceDigits: 0 }],
    ['seven digits', { ...valid, sequenceDigits: 7 }],
    ['unknown reset period', { ...valid, resetEvery: 'WEEK' }],
    ['a pattern with no {SEQ}', { ...valid, numberPattern: '{PREFIX}/{YYYY}' }],
    [
      'a pattern that breaks its reset rule',
      { ...valid, numberPattern: '{PREFIX}-{SEQ}' },
    ],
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
});

describe('numberPatternProblem', () => {
  it('accepts the default pattern and the firm pattern', () => {
    expect(numberPatternProblem('{PREFIX}-{YYYY}-{SEQ}', 'YEAR')).toBeNull();
    expect(
      numberPatternProblem('{PREFIX}/{YYYY}/{MM}/{SEQ}', 'YEAR'),
    ).toBeNull();
    expect(
      numberPatternProblem('{PREFIX}/{YYYY}/{MM}/{SEQ}', 'MONTH'),
    ).toBeNull();
    expect(numberPatternProblem('{PREFIX}-{SEQ}', 'NEVER')).toBeNull();
    expect(numberPatternProblem('Q{YY}.{SEQ}', 'YEAR')).toBeNull();
  });

  it.each([
    ['no {SEQ}', '{PREFIX}-{YYYY}', 'YEAR'],
    ['two {SEQ}', '{SEQ}-{SEQ}-{YYYY}', 'YEAR'],
    ['a repeated token', '{YYYY}-{YYYY}-{SEQ}', 'YEAR'],
    ['an unknown token', '{PREFIX}-{DAY}-{SEQ}', 'NEVER'],
    ['a stray brace', '{PREFIX}-{SEQ', 'NEVER'],
    ['a space', '{PREFIX} {SEQ}', 'NEVER'],
    ['lower-case literals', 'qt-{SEQ}', 'NEVER'],
    ['starting with a dash', '-{SEQ}-{YYYY}', 'YEAR'],
    ['yearly reset without a year token', '{PREFIX}-{SEQ}', 'YEAR'],
    ['monthly reset without {MM}', '{PREFIX}-{YYYY}-{SEQ}', 'MONTH'],
    ['under 3 characters', '{SEQ', 'NEVER'],
    ['over 40 characters', `${'A'.repeat(38)}{SEQ}`, 'NEVER'],
  ] as const)('refuses %s', (_name, pattern, reset) => {
    expect(numberPatternProblem(pattern, reset)).not.toBeNull();
  });
});
