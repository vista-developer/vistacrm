import { normalizePhone } from './phone';

describe('normalizePhone', () => {
  it('normalizes a local AE mobile', () => {
    expect(normalizePhone('056 370 0358')).toEqual({
      valid: true,
      e164: '+971563700358',
    });
  });

  it('normalizes a local AE landline', () => {
    expect(normalizePhone('04 331 2345')).toEqual({
      valid: true,
      e164: '+97143312345',
    });
  });

  it('accepts +971 and 00971 forms', () => {
    expect(normalizePhone('+971 56 370 0358')).toEqual({
      valid: true,
      e164: '+971563700358',
    });
    expect(normalizePhone('00971563700358')).toEqual({
      valid: true,
      e164: '+971563700358',
    });
  });

  it('accepts a foreign number', () => {
    expect(normalizePhone('+44 20 7946 0958')).toEqual({
      valid: true,
      e164: '+442079460958',
    });
  });

  it('rejects too short, letters and empty', () => {
    expect(normalizePhone('12345')).toEqual({ valid: false });
    expect(normalizePhone('056abc0358')).toEqual({ valid: false });
    expect(normalizePhone('')).toEqual({ valid: false });
    expect(normalizePhone('   ')).toEqual({ valid: false });
  });
});
