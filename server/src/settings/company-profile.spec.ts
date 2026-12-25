/* eslint-disable @typescript-eslint/no-unused-vars */
import { defaultCompanyProfile, parseCompanyProfile } from './company-profile';

const valid = {
  legalName: 'Vista Accounting LLC',
  addressLines: ['Office 1', 'Dubai'],
  trn: '100123456700003',
  phone: '+971501234567',
  additionalPhones: ['+97141234567'],
  email: 'info@vista.test',
  privacyEmail: 'privacy@vista.test',
  website: 'https://vista.test',
};

describe('parseCompanyProfile', () => {
  it('accepts a full profile and one with only the legal name', () => {
    expect(parseCompanyProfile(valid)).toEqual(valid);
    expect(
      parseCompanyProfile({ legalName: 'Vista', addressLines: [] }),
    ).toEqual({
      legalName: 'Vista',
      addressLines: [],
      trn: null,
      phone: null,
      additionalPhones: [],
      email: null,
      privacyEmail: null,
      website: null,
    });
  });

  it('falls back to the company name by default', () => {
    expect(defaultCompanyProfile('Vista Co')).toEqual({
      legalName: 'Vista Co',
      addressLines: [],
      trn: null,
      phone: null,
      additionalPhones: [],
      email: null,
      privacyEmail: null,
      website: null,
    });
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['a one character name', { ...valid, legalName: 'V' }],
    ['a name over 200', { ...valid, legalName: 'x'.repeat(201) }],
    ['missing name', { ...valid, legalName: undefined }],
    [
      'five address lines',
      { ...valid, addressLines: ['a', 'b', 'c', 'd', 'e'] },
    ],
    ['an empty address line', { ...valid, addressLines: ['a', ' '] }],
    ['an address line over 120', { ...valid, addressLines: ['x'.repeat(121)] }],
    ['address lines not an array', { ...valid, addressLines: 'Dubai' }],
    ['a 14 digit TRN', { ...valid, trn: '10012345670000' }],
    ['a TRN with letters', { ...valid, trn: '10012345670000A' }],
    ['a phone without +', { ...valid, phone: '971501234567' }],
    ['a phone with spaces', { ...valid, phone: '+971 50 123 4567' }],
    ['a bad email', { ...valid, email: 'not-an-email' }],
    ['a bad privacy email', { ...valid, privacyEmail: 'nope' }],
    ['an email over 254', { ...valid, email: `${'a'.repeat(250)}@x.co` }],
    ['a blank website', { ...valid, website: '  ' }],
    ['a website over 200', { ...valid, website: 'x'.repeat(201) }],
    ['a numeric trn', { ...valid, trn: 100123456700003 }],
    [
      'three additional phones',
      {
        ...valid,
        additionalPhones: ['+971501111111', '+971502222222', '+971503333333'],
      },
    ],
    [
      'an additional phone without +',
      { ...valid, additionalPhones: ['971501234567'] },
    ],
    [
      'additional phones not an array',
      { ...valid, additionalPhones: '+971501234567' },
    ],
  ])('refuses %s', (_name, value) => {
    expect(parseCompanyProfile(value)).toBeNull();
  });

  it('reads a stored profile without additional phones as none', () => {
    const { additionalPhones: _extra, ...old } = valid;
    expect(parseCompanyProfile(old)).toEqual({
      ...valid,
      additionalPhones: [],
    });
  });

  it('reads a stored profile without a privacy email as none', () => {
    const { privacyEmail: _p, ...old } = valid;
    expect(parseCompanyProfile(old)?.privacyEmail).toBeNull();
  });

  it('accepts four address lines of 120 characters', () => {
    const line = 'x'.repeat(120);
    expect(
      parseCompanyProfile({ ...valid, addressLines: [line, line, line, line] }),
    ).not.toBeNull();
  });
});
