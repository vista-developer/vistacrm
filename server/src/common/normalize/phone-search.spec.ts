import { phoneSearchDigits } from './phone-search';

describe('phoneSearchDigits', () => {
  it('strips punctuation and spaces to digits', () => {
    expect(phoneSearchDigits('+971 50-123 (4567)')).toBe('971501234567');
    expect(phoneSearchDigits('501.234')).toBe('501234');
  });

  it('drops a leading 00 or a single leading 0', () => {
    expect(phoneSearchDigits('00971 50 123')).toBe('97150123');
    expect(phoneSearchDigits('050 123 4567')).toBe('501234567');
  });

  it('needs at least 3 digits', () => {
    expect(phoneSearchDigits('12')).toBeNull();
    expect(phoneSearchDigits('+1 2')).toBeNull();
    expect(phoneSearchDigits('123')).toBe('123');
  });

  it('checks the minimum again after leading zeros are dropped', () => {
    expect(phoneSearchDigits('000')).toBeNull();
    expect(phoneSearchDigits('0012')).toBeNull();
    expect(phoneSearchDigits('012')).toBeNull();
    expect(phoneSearchDigits('0501')).toBe('501');
  });

  it('returns null for text that is not phone-like', () => {
    expect(phoneSearchDigits('Sara Khan')).toBeNull();
    expect(phoneSearchDigits('acme 123')).toBeNull();
    expect(phoneSearchDigits('a@b.co')).toBeNull();
    expect(phoneSearchDigits('')).toBeNull();
  });
});
